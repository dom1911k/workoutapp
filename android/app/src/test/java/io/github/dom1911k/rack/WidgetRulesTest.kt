package io.github.dom1911k.rack

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDateTime

/** The same cases as src/engine/widget.test.ts, so the phone and the app agree. */
class WidgetRulesTest {
    private fun item(id: String, from: Int = 240, until: Int = 1680) = WidgetItem(id, "", id, "", "", "", from, until)

    /** A training day: weigh-in until noon, the session from 17:30 to 20:30, meals, the session again. */
    private val day = listOf(
        item("weigh", until = 720),
        item("train", 1050, 1230),
        item("breakfast", until = 616),
        item("lunch", until = 856),
        item("dinner", until = 1246),
        item("train"),
        item("end"),
    )
    private fun at(h: Int, m: Int, vararg done: String) = WidgetRules.pick(day, WidgetRules.minuteOfDay(LocalDateTime.of(2026, 12, 22, h, m)), done.toSet())?.id

    @Test fun picksTheFirstThingThatIsDueAndNotDone() {
        assertEquals("weigh", at(7, 30))
        assertEquals("breakfast", at(7, 30, "weigh"))
        assertEquals("lunch", at(7, 30, "weigh", "breakfast"))
        assertEquals("lunch", at(12, 0))
        assertEquals("dinner", at(17, 29))
        assertEquals("train", at(17, 30))
        assertEquals("dinner", at(20, 30))
        assertEquals("train", at(20, 30, "dinner"))
    }

    @Test fun afterMidnightItIsStillTheDayBefore() {
        assertEquals(1470, WidgetRules.minuteOfDay(LocalDateTime.of(2026, 12, 23, 0, 30)))
        assertEquals("train", WidgetRules.pick(day, 1470, emptySet())?.id)
        assertEquals(240, WidgetRules.minuteOfDay(LocalDateTime.of(2026, 12, 23, 4, 0)))
    }

    @Test fun nothingWithoutAPlan() = assertNull(WidgetRules.pick(emptyList(), 600, emptySet()))

    @Test fun looksAgainWhenSomethingStartsOrStopsAtTheLatestAtFour() {
        assertEquals(616, WidgetRules.nextLook(day, 600))
        assertEquals(1050, WidgetRules.nextLook(day, 900))
        assertEquals(1680, WidgetRules.nextLook(day, 1300))
        assertEquals(1680, WidgetRules.nextLook(emptyList(), 600))
        assertEquals(LocalDateTime.of(2026, 12, 23, 4, 0), WidgetRules.clock(LocalDateTime.of(2026, 12, 23, 0, 30), 1680))
        assertEquals(LocalDateTime.of(2026, 12, 22, 17, 30), WidgetRules.clock(LocalDateTime.of(2026, 12, 22, 15, 0), 1050))
    }
}
