package io.github.dom1911k.rack

import android.Manifest
import android.app.Activity
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.util.Base64
import android.view.WindowManager
import androidx.activity.result.ActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.FileProvider
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.ClearTokenRequest
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.common.api.Scope
import com.google.mlkit.common.MlKitException
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import java.io.ByteArrayOutputStream
import java.io.File
import java.lang.ref.WeakReference

/** Rack's own Android parts, for the app (see src/lib/native.ts). */
@CapacitorPlugin(
    name = "Rack",
    permissions = [Permission(strings = [Manifest.permission.POST_NOTIFICATIONS], alias = "notifications")],
)
class RackPlugin : Plugin() {

    private val ctx: Context get() = context

    override fun load() {
        instance = WeakReference(this)
    }

    @PluginMethod
    fun systemDark(call: PluginCall) {
        val night = ctx.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
        call.resolve(JSObject().put("dark", night == Configuration.UI_MODE_NIGHT_YES))
    }

    /** §5.7: the screen stays on during a workout. */
    @PluginMethod
    fun keepAwake(call: PluginCall) {
        val on = call.getBoolean("on") ?: false
        val window = activity?.window ?: return call.resolve()
        activity.runOnUiThread {
            if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            call.resolve()
        }
    }

    // ---- Backups ----

    @PluginMethod
    fun writeBackup(call: PluginCall) = background(call) {
        val text = call.getString("text") ?: throw IllegalArgumentException("No data")
        val kind = call.getString("kind") ?: "daily"
        val day = call.getString("day") ?: throw IllegalArgumentException("No day")
        val name = Backups.write(ctx, kind, day, text, call.getInt("keep") ?: 7)
        JSObject.fromJSONObject(Backups.json(ctx)).put("written", name)
    }

    @PluginMethod
    fun backups(call: PluginCall) = background(call) { JSObject.fromJSONObject(Backups.json(ctx)) }

    @PluginMethod
    fun readFile(call: PluginCall) = background(call) {
        val uri = Uri.parse(call.getString("uri") ?: throw IllegalArgumentException("No file"))
        JSObject().put("text", readText(uri))
    }

    /** The system file picker, starting in Documents/Rack/Backups. Works after a reinstall too. */
    @PluginMethod
    fun pickFile(call: PluginCall) {
        val i = Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*")
            .putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/json", "application/octet-stream", "text/plain"))
            .putExtra(
                DocumentsContract.EXTRA_INITIAL_URI,
                DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:" + Backups.FOLDER.trimEnd('/')),
            )
        startActivityForResult(call, i, "filePicked")
    }

    @ActivityCallback
    private fun filePicked(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val uri = result.data?.data ?: return call.resolve(JSObject().put("cancelled", true))
        background(call) { JSObject().put("text", readText(uri)).put("name", uri.lastPathSegment ?: "") }
    }

    private fun readText(uri: Uri): String {
        val cr = ctx.contentResolver
        val bytes = cr.openInputStream(uri)?.use { it.readBytes() } ?: throw Exception("The file couldn't be opened")
        if (bytes.size > 200 * 1024 * 1024) throw Exception("The file is too big to be a Rack backup")
        return String(bytes)
    }

    /** The share menu (Drive, mail, …) with a backup file. Android tells us what was chosen. */
    @PluginMethod
    fun shareBackup(call: PluginCall) = background(call) {
        val name = call.getString("name") ?: "rack-backup.json"
        val text = call.getString("text") ?: throw IllegalArgumentException("No data")
        val dir = File(ctx.cacheDir, "exports").apply { mkdirs(); listFiles()?.forEach { it.delete() } }
        val file = File(dir, name).apply { writeText(text) }
        val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", file)
        val send = Intent(Intent.ACTION_SEND)
            .setType("application/json")
            .putExtra(Intent.EXTRA_STREAM, uri)
            .putExtra(Intent.EXTRA_SUBJECT, "Rack backup ${name.removePrefix("rack-").removeSuffix(".json")}")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        send.clipData = ClipData.newRawUri(name, uri)
        val chosen = PendingIntent.getBroadcast(
            ctx, 0, Intent(ctx, ShareChosenReceiver::class.java),
            PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val chooser = Intent.createChooser(send, "Send backup", chosen.intentSender)
        activity.runOnUiThread { activity.startActivity(chooser) }
        JSObject()
    }

    // ---- Rest timer ----

    @PluginMethod
    fun notificationsAllowed(call: PluginCall) {
        call.resolve(JSObject().put("allowed", NotificationManagerCompat.from(ctx).areNotificationsEnabled()))
    }

    @PluginMethod
    fun askNotifications(call: PluginCall) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) {
            return notificationsAllowed(call)
        }
        requestPermissionForAlias("notifications", call, "notificationsAnswered")
    }

    @PermissionCallback
    private fun notificationsAnswered(call: PluginCall) = notificationsAllowed(call)

    @PluginMethod
    fun startTimer(call: PluginCall) {
        RestTimerService.start(ctx, call.getInt("seconds") ?: 120, call.getString("title") ?: "Rest", call.getString("text") ?: "")
        call.resolve(JSObject.fromJSONObject(RestTimerStore.json(ctx)))
    }

    @PluginMethod
    fun extendTimer(call: PluginCall) {
        RestTimerService.extend(ctx, call.getInt("seconds") ?: 30)
        call.resolve(JSObject.fromJSONObject(RestTimerStore.json(ctx)))
    }

    @PluginMethod
    fun skipTimer(call: PluginCall) {
        RestTimerService.skip(ctx)
        call.resolve(JSObject.fromJSONObject(RestTimerStore.json(ctx)))
    }

    @PluginMethod
    fun timer(call: PluginCall) = call.resolve(JSObject.fromJSONObject(RestTimerStore.json(ctx)))

    // ---- Barcode scanner ----

    @PluginMethod
    fun scannerReady(call: PluginCall) {
        try {
            ScannerModules.ready(ctx) { barcode, text -> call.resolve(JSObject().put("barcode", barcode).put("text", text)) }
        } catch (e: Exception) {
            call.reject(e.message ?: "Play services didn't answer")
        }
    }

    @PluginMethod
    fun prepareScanner(call: PluginCall) {
        try {
            ScannerModules.fetch(ctx)
            call.resolve(JSObject().put("started", true))
        } catch (e: Exception) {
            call.reject(e.message ?: "Play services didn't answer")
        }
    }

    @PluginMethod
    fun scanBarcode(call: PluginCall) {
        val t0 = SystemClock.elapsedRealtime()
        GmsBarcodeScanning.getClient(activity, barcodeOptions()).startScan()
            .addOnSuccessListener { b ->
                call.resolve(
                    JSObject().put("value", b.rawValue ?: "").put("format", barcodeFormatName(b.format)).put("ms", SystemClock.elapsedRealtime() - t0),
                )
            }
            .addOnCanceledListener { call.resolve(JSObject().put("cancelled", true)) }
            .addOnFailureListener { e -> call.reject(friendly(e)) }
    }

    /** A barcode from the app icon's "Scan" (see ShortcutScan). Waits while the camera is open. */
    @PluginMethod
    fun takeShortcutScan(call: PluginCall) = ShortcutScan.take(call)

    // ---- Meal reminders (§6.1) ----

    @PluginMethod
    fun setReminders(call: PluginCall) = background(call) {
        MealReminders.configure(ctx, call.data)
        JSObject()
    }

    @PluginMethod
    fun setLogged(call: PluginCall) = background(call) {
        val meals = call.getArray("meals")?.toList<String>() ?: emptyList()
        MealReminders.setLogged(ctx, call.getString("day") ?: "", meals)
        JSObject()
    }

    @PluginMethod
    fun takeReminderAnswers(call: PluginCall) = background(call) { JSObject().put("answers", MealReminders.takeAnswers(ctx)) }

    /** §10.7 what the home screen widget shows on the coming days. */
    @PluginMethod
    fun setWidget(call: PluginCall) = background(call) {
        RackWidget.configure(ctx, call.getArray("days") ?: JSArray())
        JSObject()
    }

    /** Android's own "Add to home screen?" question. */
    @PluginMethod
    fun addWidget(call: PluginCall) = background(call) {
        val manager = AppWidgetManager.getInstance(ctx)
        val supported = manager.isRequestPinAppWidgetSupported && manager.requestPinAppWidget(ComponentName(ctx, RackWidget::class.java), null, null)
        JSObject().put("supported", supported).put("placed", RackWidget.placed(ctx))
    }

    private fun friendly(e: Exception): String =
        if (e is MlKitException && e.errorCode == MlKitException.UNAVAILABLE) {
            "Google Play services is still fetching this part. Wait a minute on Wi-Fi"
        } else {
            e.message ?: e.javaClass.simpleName
        }

    // ---- Nutrition label ----

    /**
     * Takes a photo with the camera app, then reads its text on the phone. The photo is deleted
     * afterwards. With `withPhoto`, a shrunk copy comes back too, kept only in memory, for the AI
     * helper when the phone can't read the label (§6.6 foreign labels).
     */
    @PluginMethod
    fun readLabel(call: PluginCall) {
        val file = labelFile().also { it.parentFile?.mkdirs(); it.delete() }
        val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", file)
        val i = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
            .putExtra(MediaStore.EXTRA_OUTPUT, uri)
            .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        i.clipData = ClipData.newRawUri("label", uri)
        try {
            startActivityForResult(call, i, "labelPhotoTaken")
        } catch (e: Exception) {
            call.reject("No camera app answered")
        }
    }

    private fun labelFile() = File(ctx.cacheDir, "label/label.jpg")

    @ActivityCallback
    private fun labelPhotoTaken(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val file = labelFile()
        if (result.resultCode != Activity.RESULT_OK || !file.exists() || file.length() == 0L) {
            file.delete()
            return call.resolve(JSObject().put("cancelled", true))
        }
        Thread {
            try {
                val image = InputImage.fromFilePath(ctx, Uri.fromFile(file))
                val t0 = SystemClock.elapsedRealtime()
                ScannerModules.recognizer().process(image)
                    .addOnSuccessListener { text ->
                        val ms = SystemClock.elapsedRealtime() - t0
                        val out = JSObject().put("lines", linesJson(text)).put("width", image.width).put("height", image.height).put("ms", ms)
                        if (call.getBoolean("withPhoto", false) == true) {
                            try {
                                out.put("photo", shrunkJpeg(file, call.getInt("longSide", 1120)!!, call.getInt("quality", 80)!!).getString("data"))
                            } catch (_: Exception) {
                            }
                        }
                        file.delete()
                        call.resolve(out)
                    }
                    .addOnFailureListener { e ->
                        file.delete()
                        call.reject(friendly(e))
                    }
            } catch (e: Exception) {
                file.delete()
                call.reject("The photo couldn't be read: ${e.message}")
            }
        }.start()
    }

    private fun linesJson(text: Text): JSArray {
        val out = JSArray()
        fun box(r: android.graphics.Rect?) = JSArray().apply { listOf(r?.left ?: 0, r?.top ?: 0, r?.right ?: 0, r?.bottom ?: 0).forEach { put(it) } }
        for (block in text.textBlocks) for (line in block.lines) {
            val els = JSArray()
            for (e in line.elements) els.put(JSObject().put("text", e.text).put("box", box(e.boundingBox)))
            out.put(JSObject().put("text", line.text).put("box", box(line.boundingBox)).put("elements", els))
        }
        return out
    }

    // ---- Meal photos (§6.6) ----

    /**
     * Takes a photo with the camera app and returns it shrunk to `longSide` pixels as JPEG, turned
     * upright. Re-encoding drops the camera's metadata (place, time, phone), so none of it goes
     * along. The full-size photo is deleted straight away.
     */
    @PluginMethod
    fun takePhoto(call: PluginCall) {
        val file = mealFile().also { it.parentFile?.mkdirs(); it.delete() }
        val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", file)
        val i = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
            .putExtra(MediaStore.EXTRA_OUTPUT, uri)
            .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        i.clipData = ClipData.newRawUri("meal", uri)
        try {
            startActivityForResult(call, i, "mealPhotoTaken")
        } catch (e: Exception) {
            call.reject("No camera app answered")
        }
    }

    private fun mealFile() = File(ctx.cacheDir, "meal/meal.jpg")

    /**
     * §9 an optional photo for a note from when it went well: usually an old one, so from the
     * gallery. Android's photo picker needs no permission and shows only what I pick to Rack.
     * The picked photo is shrunk like a camera photo; the original stays where it is.
     */
    @PluginMethod
    fun pickPhoto(call: PluginCall) {
        val i = if (Build.VERSION.SDK_INT >= 33) Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*") // without a type it offers videos too
        else Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*")
        try {
            startActivityForResult(call, i, "photoPicked")
        } catch (e: Exception) {
            call.reject("No photo picker answered")
        }
    }

    @ActivityCallback
    private fun photoPicked(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val uri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri == null) return call.resolve(JSObject().put("cancelled", true))
        val file = mealFile().also { it.parentFile?.mkdirs(); it.delete() }
        Thread {
            try {
                ctx.contentResolver.openInputStream(uri)?.use { input -> file.outputStream().use { input.copyTo(it) } }
                    ?: throw Exception("it couldn't be opened")
                call.resolve(shrunkJpeg(file, call.getInt("longSide", 1120)!!, call.getInt("quality", 80)!!))
            } catch (e: Exception) {
                call.reject("The photo couldn't be read: ${e.message}")
            } finally {
                file.delete()
            }
        }.start()
    }

    @ActivityCallback
    private fun mealPhotoTaken(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val file = mealFile()
        if (result.resultCode != Activity.RESULT_OK || !file.exists() || file.length() == 0L) {
            file.delete()
            return call.resolve(JSObject().put("cancelled", true))
        }
        Thread {
            try {
                call.resolve(shrunkJpeg(file, call.getInt("longSide", 1120)!!, call.getInt("quality", 80)!!))
            } catch (e: Exception) {
                call.reject("The photo couldn't be read: ${e.message}")
            } finally {
                file.delete()
            }
        }.start()
    }

    /** The photo at most `long` pixels on its long side, upright, as base64 JPEG. */
    private fun shrunkJpeg(file: File, long: Int, quality: Int): JSObject {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.path, bounds)
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= long) sample *= 2
        val bmp = BitmapFactory.decodeFile(file.path, BitmapFactory.Options().apply { inSampleSize = sample })
            ?: throw IllegalStateException("not an image")
        val turn = when (ExifInterface(file.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> 0f
        }
        val k = minOf(1f, long.toFloat() / maxOf(bmp.width, bmp.height))
        val m = Matrix().apply {
            postScale(k, k)
            postRotate(turn)
        }
        val out = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true)
        val w = out.width
        val h = out.height
        val bytes = ByteArrayOutputStream().use {
            out.compress(Bitmap.CompressFormat.JPEG, quality, it)
            it.toByteArray()
        }
        if (out !== bmp) out.recycle()
        bmp.recycle()
        return JSObject().put("data", Base64.encodeToString(bytes, Base64.NO_WRAP)).put("width", w).put("height", h)
    }

    // ---- The AI helper's key (§6.6), see AiKey.kt ----

    @PluginMethod
    fun aiKeySave(call: PluginCall) = background(call) {
        val key = call.getString("key")?.trim().orEmpty()
        if (key.isEmpty()) throw IllegalArgumentException("No key")
        AiKey.save(ctx, key)
        JSObject().put("saved", true).put("hint", AiKey.hint(ctx))
    }

    @PluginMethod
    fun aiKeyStatus(call: PluginCall) = background(call) {
        val hint = AiKey.hint(ctx)
        JSObject().put("saved", hint != null).put("hint", hint)
    }

    /** The key itself, for one request. Only called right before talking to the API. */
    @PluginMethod
    fun aiKeyRead(call: PluginCall) = background(call) {
        JSObject().put("key", AiKey.read(ctx) ?: throw IllegalStateException("No key saved"))
    }

    @PluginMethod
    fun aiKeyDelete(call: PluginCall) = background(call) {
        AiKey.delete(ctx)
        JSObject().put("saved", false)
    }

    // ---- Ask in the Claude app (no key: the request goes by hand through my Claude subscription) ----

    private fun claudeOnPhone(): Boolean = try {
        ctx.packageManager.getPackageInfo(CLAUDE_APP, 0)
        true
    } catch (e: PackageManager.NameNotFoundException) {
        false
    }

    @PluginMethod
    fun claudeInstalled(call: PluginCall) = call.resolve(JSObject().put("installed", claudeOnPhone()))

    /**
     * The request on the clipboard first (it stays there whatever happens next), then Android's
     * share with the photo and the text together: straight into the Claude app if it's installed
     * and takes it, otherwise the share menu. The photo is a copy in Rack's private cache; the
     * next share or the next start deletes it.
     */
    @PluginMethod
    fun shareToClaude(call: PluginCall) = background(call) {
        val text = call.getString("text") ?: throw IllegalArgumentException("No text")
        val photo = call.getString("photo")
        val clip = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clip.setPrimaryClip(ClipData.newPlainText("Request for Claude", text))
        val dir = File(ctx.cacheDir, "share").apply { mkdirs(); listFiles()?.forEach { it.delete() } }
        val send = Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_TEXT, text)
        if (photo != null) {
            val file = File(dir, "meal-${System.currentTimeMillis()}.jpg").apply { writeBytes(Base64.decode(photo, Base64.DEFAULT)) }
            val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", file)
            send.setType("image/jpeg").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            send.clipData = ClipData.newRawUri("Meal photo", uri)
        } else send.setType("text/plain")
        val direct = Intent(send).setPackage(CLAUDE_APP)
        val claude = direct.resolveActivity(ctx.packageManager) != null
        val go = if (claude) direct else Intent.createChooser(send, "Ask Claude")
        activity.runOnUiThread { activity.startActivity(go) }
        JSObject().put("app", if (claude) "claude" else "chooser").put("installed", claude || claudeOnPhone())
    }

    /** §11 "Copy summary for Claude": the text onto the clipboard, nothing else. */
    @PluginMethod
    fun copyText(call: PluginCall) = background(call) {
        val text = call.getString("text") ?: throw IllegalArgumentException("No text")
        val clip = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clip.setPrimaryClip(ClipData.newPlainText(call.getString("label") ?: "Rack", text))
        JSObject().put("copied", true)
    }

    /** What's on the clipboard, as text: Claude's answer, copied. Android only allows this while Rack is in front. */
    @PluginMethod
    fun clipboardText(call: PluginCall) {
        activity.runOnUiThread {
            try {
                val clip = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                val item = clip.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)
                val text = item?.coerceToText(ctx)?.toString()
                call.resolve(JSObject().apply { if (text != null) put("text", text) })
            } catch (e: Exception) {
                call.resolve(JSObject())
            }
        }
    }

    /** The shared photo copy, gone. */
    @PluginMethod
    fun claudeCleanup(call: PluginCall) = background(call) {
        File(ctx.cacheDir, "share").listFiles()?.forEach { it.delete() }
        JSObject()
    }

    // ---- Open Food Facts (§6.4) ----

    /**
     * A GET with Rack's own User-Agent, which Open Food Facts asks for (a WebView can't set it).
     * Only to Open Food Facts: nothing else needs the internet except updates.
     */
    @PluginMethod
    fun httpGet(call: PluginCall) = background(call) {
        val url = java.net.URL(call.getString("url") ?: throw IllegalArgumentException("No address"))
        if (url.protocol != "https" || !(url.host == "openfoodfacts.org" || url.host.endsWith(".openfoodfacts.org"))) {
            throw IllegalArgumentException("Only Open Food Facts")
        }
        val version = ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName ?: "dev"
        val c = url.openConnection() as java.net.HttpURLConnection
        c.connectTimeout = 8000
        c.readTimeout = 12000
        c.setRequestProperty("User-Agent", "Rack/$version (Android; +https://github.com/dom1911k/workoutapp)")
        c.setRequestProperty("Accept", "application/json")
        try {
            val status = c.responseCode
            val body = (if (status in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            JSObject().put("status", status).put("text", body)
        } finally {
            c.disconnect()
        }
    }

    // ---- Google Drive (§11.1) ----

    /**
     * Access to Rack's own files in my Google Drive, from Google Play services. Google asks once;
     * after that it's silent. Without "ask" nothing ever opens: the app then shows a line instead.
     */
    @PluginMethod
    fun driveToken(call: PluginCall) {
        val client = Identity.getAuthorizationClient(activity)
        val request = AuthorizationRequest.builder().setRequestedScopes(listOf(Scope(DRIVE_SCOPE))).build()
        val authorize = {
            client.authorize(request)
                .addOnSuccessListener { r ->
                    val window = r.pendingIntent
                    if (!r.hasResolution() || window == null) {
                        call.resolve(JSObject().put("token", r.accessToken))
                    } else if (call.getBoolean("ask") != true) {
                        call.resolve(JSObject().put("needsAsk", true))
                    } else {
                        val intent = ActivityResultContracts.StartIntentSenderForResult()
                            .createIntent(ctx, IntentSenderRequest.Builder(window.intentSender).build())
                        startActivityForResult(call, intent, "driveAnswered")
                    }
                }
                .addOnFailureListener { rejectDrive(call, it) }
        }
        val refused = call.getString("refused")
        if (refused == null) {
            authorize()
        } else {
            // Google didn't take this one: out of Play services' store, so the next one is new.
            client.clearToken(ClearTokenRequest.builder().setToken(refused).build()).addOnCompleteListener { authorize() }
        }
    }

    @ActivityCallback
    private fun driveAnswered(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        try {
            val r = Identity.getAuthorizationClient(activity).getAuthorizationResultFromIntent(result.data)
            call.resolve(JSObject().put("token", r.accessToken))
        } catch (e: ApiException) {
            if (e.statusCode == CommonStatusCodes.CANCELED) call.resolve(JSObject().put("cancelled", true)) else rejectDrive(call, e)
        }
    }

    private fun rejectDrive(call: PluginCall, e: Exception) {
        when ((e as? ApiException)?.statusCode) {
            CommonStatusCodes.NETWORK_ERROR -> call.reject("No internet right now.", "OFFLINE")
            CommonStatusCodes.DEVELOPER_ERROR -> call.reject("Google doesn’t know this app yet. Check the Android client in your Google project: package name and fingerprint.", "SETUP")
            else -> call.reject("Google’s sign-in didn’t work (${e.message ?: e.javaClass.simpleName}).", "OTHER")
        }
    }

    // ---- Helpers ----

    private fun background(call: PluginCall, work: () -> JSObject) {
        Thread {
            try {
                call.resolve(work())
            } catch (e: Exception) {
                call.reject(e.message ?: e.javaClass.simpleName)
            }
        }.start()
    }

    companion object {
        /** The Claude app's package on Google Play. */
        private const val CLAUDE_APP = "com.anthropic.claude"

        /** Only files Rack made itself, nothing else in my Drive. */
        private const val DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file"

        private var instance: WeakReference<RackPlugin>? = null

        /** Tells the app the timer changed (started, +30 s, skipped, rang), if it's running. */
        fun emitTimer(ctx: Context) {
            val p = instance?.get() ?: return
            p.notifyListeners("timer", JSObject.fromJSONObject(RestTimerStore.json(ctx)), true)
        }

        /** "Ate my usual" or "Skipped" was tapped in a notification while Rack is open. */
        fun emitReminderAnswer() {
            val p = instance?.get() ?: return
            p.notifyListeners("reminderAnswer", JSObject(), false)
        }
    }
}
