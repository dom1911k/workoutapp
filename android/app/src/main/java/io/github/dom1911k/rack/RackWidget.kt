package io.github.dom1911k.rack

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDateTime
import java.time.ZoneId

/** One thing the widget can show, and the minutes of the app's day it's due (04:00 = 240). */
data class WidgetItem(
    val id: String,
    val label: String,
    val title: String,
    val detail: String,
    val button: String,
    val link: String,
    val from: Int,
    val until: Int,
)

/** The same rules as src/engine/widget.ts (`pick`, `nextLook`), so the phone and the app agree. */
object WidgetRules {
    const val DAY_UNTIL = (24 + ReminderRules.DAY_START_HOUR) * 60

    /** After midnight it's still the day before: 00:30 is minute 1470. */
    fun minuteOfDay(now: LocalDateTime): Int = now.hour * 60 + now.minute + if (now.hour < ReminderRules.DAY_START_HOUR) 24 * 60 else 0

    fun pick(items: List<WidgetItem>, minute: Int, done: Set<String>): WidgetItem? =
        items.firstOrNull { minute >= it.from && minute < it.until && it.id !in done }

    fun nextLook(items: List<WidgetItem>, minute: Int): Int =
        items.flatMap { listOf(it.from, it.until) }.filter { it > minute }.plus(DAY_UNTIL).min()

    /** When that minute is on the clock. */
    fun clock(now: LocalDateTime, minute: Int): LocalDateTime = ReminderRules.appDay(now).atStartOfDay().plusMinutes(minute.toLong())
}

/**
 * §10.7 the home screen widget: today's next thing, with one button that opens Rack at the right
 * place. The app sends what's next for the coming days; this picks by the clock, also while Rack
 * is closed. It looks again when something starts or stops being due, without waking the phone.
 */
class RackWidget : AppWidgetProvider() {

    override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action == ACTION_LOOK) update(ctx) else super.onReceive(ctx, intent)
    }

    override fun onUpdate(ctx: Context, manager: AppWidgetManager, ids: IntArray) = update(ctx)

    override fun onAppWidgetOptionsChanged(ctx: Context, manager: AppWidgetManager, id: Int, options: Bundle) = update(ctx)

    override fun onDisabled(ctx: Context) {
        ctx.getSystemService(AlarmManager::class.java).cancel(lookIntent(ctx))
    }

    companion object {
        private const val ACTION_LOOK = "io.github.dom1911k.rack.WIDGET_LOOK"
        /** Below this height (dp) the third line doesn't fit. */
        private const val DETAIL_FROM_DP = 76

        private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences("widget", Context.MODE_PRIVATE)
        private fun ids(ctx: Context): IntArray = AppWidgetManager.getInstance(ctx).getAppWidgetIds(ComponentName(ctx, RackWidget::class.java))
        fun placed(ctx: Context): Int = ids(ctx).size

        /** From the app: the plan for the coming days. */
        fun configure(ctx: Context, days: JSONArray) {
            prefs(ctx).edit().putString("days", days.toString()).apply()
            update(ctx)
        }

        /** The plan for this day, or null when Rack hasn't been opened for too long. */
        private fun itemsOn(ctx: Context, day: String): List<WidgetItem>? {
            val days = prefs(ctx).getString("days", null)?.let { runCatching { JSONArray(it) }.getOrNull() } ?: return null
            val d = (0 until days.length()).map { days.getJSONObject(it) }.firstOrNull { it.optString("day") == day } ?: return null
            val list = d.optJSONArray("items") ?: return null
            return (0 until list.length()).map { read(list.getJSONObject(it)) }
        }

        private fun read(o: JSONObject) = WidgetItem(
            o.optString("id"), o.optString("label"), o.optString("title"), o.optString("detail"),
            o.optString("button"), o.optString("link"), o.optInt("from"), o.optInt("until"),
        )

        fun update(ctx: Context) {
            val all = ids(ctx)
            if (all.isEmpty()) return
            val now = LocalDateTime.now()
            val day = ReminderRules.appDay(now).toString()
            val minute = WidgetRules.minuteOfDay(now)
            val items = itemsOn(ctx, day)
            val item = items?.let { WidgetRules.pick(it, minute, MealReminders.doneMeals(ctx, day)) }
                ?: WidgetItem("none", "Rack", "Open Rack", "to see what’s next today", "Open", "rack://today", 0, 0)
            val manager = AppWidgetManager.getInstance(ctx)
            for (id in all) {
                val height = manager.getAppWidgetOptions(id)?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT) ?: 0
                manager.updateAppWidget(id, views(ctx, item, height == 0 || height >= DETAIL_FROM_DP))
            }
            lookAgain(ctx, now, WidgetRules.nextLook(items ?: emptyList(), minute))
        }

        internal fun views(ctx: Context, item: WidgetItem, withDetail: Boolean): RemoteViews = RemoteViews(ctx.packageName, R.layout.widget).apply {
            setTextViewText(R.id.widget_label, item.label)
            setTextViewText(R.id.widget_title, item.title)
            setTextViewText(R.id.widget_detail, item.detail)
            setViewVisibility(R.id.widget_detail, if (withDetail && item.detail.isNotEmpty()) View.VISIBLE else View.GONE)
            setTextViewText(R.id.widget_button, item.button)
            setViewVisibility(R.id.widget_button, if (item.button.isNotEmpty()) View.VISIBLE else View.GONE)
            setOnClickPendingIntent(android.R.id.background, openIntent(ctx, "rack://today", 1))
            if (item.button.isNotEmpty()) setOnClickPendingIntent(R.id.widget_button, openIntent(ctx, item.link, 2))
        }

        private fun openIntent(ctx: Context, link: String, code: Int): PendingIntent = PendingIntent.getActivity(
            ctx, code,
            Intent(Intent.ACTION_VIEW, Uri.parse(link), ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

        private fun lookIntent(ctx: Context): PendingIntent = PendingIntent.getBroadcast(
            ctx, 0, Intent(ctx, RackWidget::class.java).setAction(ACTION_LOOK),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

        /** RTC, not RTC_WAKEUP: with the screen off it waits until the phone wakes up anyway. */
        private fun lookAgain(ctx: Context, now: LocalDateTime, minute: Int) {
            val at = WidgetRules.clock(now, minute).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
            val am = ctx.getSystemService(AlarmManager::class.java)
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExact(AlarmManager.RTC, at, lookIntent(ctx))
            else am.set(AlarmManager.RTC, at, lookIntent(ctx))
        }
    }
}
