package io.github.dom1911k.rack

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.LocalDateTime

/** What Android checks again when the note's alarm goes off. When it's due: src/engine/note.test.ts. */
class NoteRulesTest {
    private val from = NoteRules.minutes("21:30")
    private val to = NoteRules.minutes("08:00")
    private val today = "2026-12-17"

    private fun send(day: String = today, done: Boolean = false, quiet: Boolean = false, sent: Int = 0) =
        NoteRules.shouldSend(day, today, done, quiet, sent, 1)

    @Test fun quietHoursGoOverMidnight() {
        assertFalse(NoteRules.inQuiet(NoteRules.minutes("21:29"), from, to))
        assertTrue(NoteRules.inQuiet(NoteRules.minutes("21:30"), from, to))
        assertTrue(NoteRules.inQuiet(NoteRules.minutes("03:00"), from, to))
        assertTrue(NoteRules.inQuiet(NoteRules.minutes("07:59"), from, to))
        assertFalse(NoteRules.inQuiet(NoteRules.minutes("08:00"), from, to))
    }

    @Test fun onceADayAndNotInTheQuietHours() {
        assertTrue(send())
        assertFalse(send(sent = 1))
        assertFalse(send(quiet = true))
    }

    @Test fun notForAMealThatIsDoneOrFromAnotherDay() {
        assertFalse(send(done = true))
        assertFalse(send(day = "2026-12-16"))
    }

    @Test fun theDayStartsAtFour() {
        assertEquals(LocalDate.of(2026, 12, 16), NoteRules.appDay(LocalDateTime.of(2026, 12, 17, 3, 59)))
        assertEquals(LocalDate.of(2026, 12, 17), NoteRules.appDay(LocalDateTime.of(2026, 12, 17, 4, 0)))
    }
}
