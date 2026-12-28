package io.github.dom1911k.rack

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId

/** The rules checked again at the moment the note would be sent. When it's due comes from src/engine/note.ts. */
object NoteRules {
    /** The app's day starts at 04:00, like everywhere in Rack. */
    const val DAY_START_HOUR = 4

    fun minutes(t: String): Int {
        val (h, m) = t.split(":").map { it.trim().toInt() }
        return h * 60 + m
    }

    fun inQuiet(min: Int, from: Int, to: Int): Boolean = if (from <= to) min in from until to else min >= from || min < to

    fun appDay(now: LocalDateTime): LocalDate = if (now.hour < DAY_START_HOUR) now.toLocalDate().minusDays(1) else now.toLocalDate()

    /** Only on its own day, for a meal still open, outside the quiet hours, and at most once a day. */
    fun shouldSend(day: String, today: String, mealDone: Boolean, quiet: Boolean, sentToday: Int, maxPerDay: Int): Boolean =
        day == today && !mealDone && !quiet && sentToday < maxPerDay
}

/**
 * §6.1, §10.4 the note after a long gap: one quiet notification, 45 minutes after the gap is
 * reached, only if a main meal is open, at most once a day, none from 21:30 to 08:00. It has the
 * answer built in: "Ate my usual" and "Skipped" work without opening Rack, "Open" opens the meal.
 *
 * Rack works out when it's due (src/engine/note.ts) after every change. Android's alarm clock sends
 * it, also when Rack is closed. Answers wait here until Rack takes them over.
 */
object GapNote {
    private const val CHANNEL = "long_gap"
    private const val ID = 4000
    private const val ACTION_SEND = "io.github.dom1911k.rack.NOTE_SEND"
    private const val ACTION_ANSWER = "io.github.dom1911k.rack.NOTE_ANSWER"
    private const val EXTRA_MEAL = "meal"
    private const val EXTRA_DAY = "day"
    private const val EXTRA_ANSWER = "answer"

    /** The name is from the meal reminders before 0.12: an answer not taken over yet survives the update. */
    private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences("meal_reminders", Context.MODE_PRIVATE)
    private fun obj(ctx: Context, key: String) = prefs(ctx).getString(key, null)?.let { runCatching { JSONObject(it) }.getOrNull() }
    private fun list(ctx: Context, key: String) = prefs(ctx).getString(key, null)?.let { runCatching { JSONArray(it) }.getOrNull() } ?: JSONArray()

    // ---- What the app sends ----

    /** The day so far (`day`, `logged`, `ate`) and today's note, if there is one (`note`). */
    fun configure(ctx: Context, state: JSONObject) {
        prefs(ctx).edit().putString("state", state.toString()).apply()
        // A note already showing goes away once its meal is logged, or once I ate something else.
        val sent = obj(ctx, "sent")
        val logged = doneMeals(ctx, state.optString("day"))
        if (sent != null && (sent.optString("meal") in logged || state.optLong("ate") > sent.optLong("ate"))) NotificationManagerCompat.from(ctx).cancel(ID)
        schedule(ctx)
        RackWidget.update(ctx)
    }

    /** Meals logged or answered on this day, for the widget: also those Rack hasn't taken over yet. */
    fun doneMeals(ctx: Context, day: String): Set<String> {
        val logged = obj(ctx, "state")?.takeIf { it.optString("day") == day }?.optJSONArray("logged") ?: JSONArray()
        val answers = list(ctx, "answers")
        return (0 until logged.length()).map { logged.getString(it) }.toSet() +
            (0 until answers.length()).map { answers.getJSONObject(it) }.filter { it.optString("day") == day }.map { it.optString("meal") }
    }

    /** Answers tapped in the note since Rack last looked, oldest first. Cleared once taken. */
    @Synchronized
    fun takeAnswers(ctx: Context): JSONArray {
        val a = list(ctx, "answers")
        if (a.length() > 0) prefs(ctx).edit().remove("answers").apply()
        return a
    }

    // ---- The alarm ----

    /** One alarm, or none. Also after a restart, an update, or a change of time or time zone. */
    fun schedule(ctx: Context) {
        val am = ctx.getSystemService(AlarmManager::class.java)
        val pi = PendingIntent.getBroadcast(
            ctx, ID, Intent(ctx, NoteReceiver::class.java).setAction(ACTION_SEND),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val at = obj(ctx, "state")?.optJSONObject("note")?.optLong("at") ?: 0
        // Its moment passed while the phone was off: dropped, not sent late.
        if (at <= System.currentTimeMillis()) return am.cancel(pi)
        if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
    }

    private fun send(ctx: Context) {
        val state = obj(ctx, "state") ?: return
        val note = state.optJSONObject("note") ?: return
        val now = LocalDateTime.now()
        val today = NoteRules.appDay(now).toString()
        val sent = obj(ctx, "sent")?.takeIf { it.optString("day") == today }?.optInt("count") ?: 0
        val quiet = NoteRules.inQuiet(now.hour * 60 + now.minute, NoteRules.minutes(state.optString("quietFrom", "21:30")), NoteRules.minutes(state.optString("quietTo", "08:00")))
        val meal = note.optString("meal")
        if (!NotificationManagerCompat.from(ctx).areNotificationsEnabled()) return
        if (!NoteRules.shouldSend(state.optString("day"), today, meal in doneMeals(ctx, today), quiet, sent, state.optInt("maxPerDay", 1))) return
        post(ctx, today, meal, note)
        prefs(ctx).edit().putString("sent", JSONObject().put("day", today).put("count", sent + 1).put("meal", meal).put("ate", state.optLong("ate")).toString()).apply()
    }

    private fun post(ctx: Context, day: String, meal: String, note: JSONObject) {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        nm.deleteNotificationChannel("meal_reminders") // the reminders per meal, before 0.12
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL, "After a long gap", NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "One quiet note, at most once a day, if you haven’t eaten for a long time"
                setSound(null, null)
                enableVibration(false)
            },
        )
        val open = PendingIntent.getActivity(
            ctx, ID + 1,
            Intent(Intent.ACTION_VIEW, Uri.parse("rack://add/${Uri.encode(meal)}"), ctx, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val b = NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_rack)
            .setContentTitle(note.optString("title"))
            .setContentText(note.optString("text"))
            .setContentIntent(open)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
        if (note.optBoolean("usual")) b.addAction(0, "Ate my usual", answerIntent(ctx, meal, day, "usual", 2))
        b.addAction(0, "Skipped", answerIntent(ctx, meal, day, "skipped", 3))
        b.addAction(0, "Open", open)
        runCatching { NotificationManagerCompat.from(ctx).notify(ID, b.build()) }
    }

    private fun answerIntent(ctx: Context, meal: String, day: String, answer: String, n: Int): PendingIntent = PendingIntent.getBroadcast(
        ctx, ID + n,
        Intent(ctx, NoteReceiver::class.java).setAction(ACTION_ANSWER).putExtra(EXTRA_MEAL, meal).putExtra(EXTRA_DAY, day).putExtra(EXTRA_ANSWER, answer),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    @Synchronized
    private fun answer(ctx: Context, meal: String, day: String, answer: String) {
        val a = list(ctx, "answers").put(JSONObject().put("day", day).put("meal", meal).put("answer", answer).put("at", System.currentTimeMillis()))
        prefs(ctx).edit().putString("answers", a.toString()).apply()
        NotificationManagerCompat.from(ctx).cancel(ID)
        RackWidget.update(ctx)
        // If Rack is open, it takes the answer over right away.
        RackPlugin.emitNoteAnswer()
    }

    internal fun handle(ctx: Context, intent: Intent) {
        when (intent.action) {
            ACTION_SEND -> send(ctx)
            ACTION_ANSWER -> answer(ctx, intent.getStringExtra(EXTRA_MEAL) ?: return, intent.getStringExtra(EXTRA_DAY) ?: return, intent.getStringExtra(EXTRA_ANSWER) ?: return)
        }
    }
}

/** The alarm going off, and the buttons in the note. */
class NoteReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) = GapNote.handle(ctx, intent)
}

/** After a restart, an app update, or a change of time or time zone, the note's alarm is set again. */
class RescheduleReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        GapNote.schedule(ctx)
        RackWidget.update(ctx)
    }
}
