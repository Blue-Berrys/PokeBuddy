package io.github.blueberrys.pokebuddy

import android.app.Activity
import android.app.Dialog
import android.content.res.ColorStateList
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.InsetDrawable
import android.graphics.drawable.RippleDrawable
import android.os.SystemClock
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * A native window at the bottom of the screen, in the look of the page. It draws everything itself,
 * because the dialogs of the system look different on each phone.
 */
class Sheet(activity: Activity, title: String, caption: String = "", face: Boolean = false) : Dialog(activity, R.style.AppTheme_Sheet) {
    private val density = activity.resources.displayMetrics.density
    private val content = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }
    private val buttons = LinearLayout(activity)
    private val scroll = ScrollView(activity).apply { addView(content) }
    private var shownAt = 0L

    init {
        val box = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(24), dp(20), dp(20))
        }
        if (face) box.addView(face(activity), LinearLayout.LayoutParams(dp(56), dp(56)).apply { gravity = Gravity.CENTER; bottomMargin = dp(12) })
        if (caption.isNotEmpty()) box.addView(label(caption, 13f, R.color.dim).apply { gravity = Gravity.CENTER })
        box.addView(
            label(title, 20f, R.color.ink).apply {
                typeface = Typeface.DEFAULT_BOLD
                gravity = Gravity.CENTER
            },
        )
        // A long text scrolls, and the buttons stay on the screen.
        box.addView(scroll, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT, 1f).apply { topMargin = dp(10) })
        box.addView(buttons, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(22) })
        setContentView(box)
        window?.run {
            setGravity(Gravity.BOTTOM)
            setLayout(minOf(activity.resources.displayMetrics.widthPixels, dp(560)), WRAP_CONTENT)
            setBackgroundDrawable(InsetDrawable(shape(R.color.surface, 32), dp(10)))
            setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        }
    }

    fun dp(size: Int) = (size * density).toInt()

    private fun shape(color: Int, radius: Int) = GradientDrawable().apply {
        setColor(context.getColor(color))
        cornerRadius = dp(radius).toFloat()
    }

    private fun label(words: String, size: Float, color: Int) = TextView(context).apply {
        text = words
        setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
        setTextColor(context.getColor(color))
    }

    /** The Herder, as on the icon of the app. */
    private fun face(activity: Activity) = FrameLayout(activity).apply {
        background = shape(R.color.ic_launcher_background, 17)
        clipToOutline = true
        // The edge of the drawing is for the launcher to cut away.
        val size = FrameLayout.LayoutParams(dp(84), dp(84), Gravity.CENTER)
        addView(ImageView(activity).apply { setImageResource(R.drawable.ic_launcher_foreground) }, size)
    }

    fun text(words: String): TextView = label(words, 15f, R.color.dim).apply {
        setLineSpacing(0f, 1.2f)
        gravity = Gravity.CENTER
    }.also(content::addView)

    /** A text exactly as it is, from its first letter to its last. */
    fun plain(words: String): TextView = label(words, 15f, R.color.ink).apply {
        setLineSpacing(0f, 1.2f)
        background = shape(R.color.inset, 18)
        setPadding(dp(16), dp(14), dp(16), dp(14))
    }.also(content::addView)

    /** Runs once the end of the content was on the screen. */
    fun whenRead(done: () -> Unit) {
        var read = false
        val look = {
            if (!read && scroll.height > 0 && !scroll.canScrollVertically(1)) {
                read = true
                done()
            }
        }
        scroll.setOnScrollChangeListener { _, _, _, _, _ -> look() }
        scroll.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> scroll.post(look) }
    }

    /**
     * What a tool wants to do. The first line is what matters most; the paragraphs after it stand in a box.
     * A paragraph like "95588: words" has its sender above it.
     */
    fun details(words: String) {
        val lead = words.substringBefore('\n').trim()
        val rest = words.substringAfter('\n', "").trim()
        val alone = rest.isEmpty() && lead.length > SHORT
        if (!alone) {
            val big = lead.length <= 8 && lead.firstOrNull()?.isDigit() == true
            if (big || lead.length <= SHORT) {
                content.addView(
                    label(lead, if (big) 44f else 18f, R.color.ink).apply {
                        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                        gravity = Gravity.CENTER
                        includeFontPadding = false
                        setPadding(0, dp(8), 0, dp(4))
                    },
                )
            } else {
                text(lead)
            }
        }
        val rows = (if (alone) lead else rest).split(Regex("\n\\s*\n")).filter { it.isNotBlank() }.flatMap { paragraph ->
            // A plain list, such as the fields of a tracker, has a row for each.
            val lines = paragraph.trim().lines()
            if (lines.all { it.startsWith("· ") }) lines.map { it.removePrefix("· ") } else listOf(paragraph)
        }
        if (rows.isEmpty()) return
        val box = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            background = shape(R.color.inset, 18)
            setPadding(dp(16), dp(4), dp(16), dp(4))
        }
        rows.forEachIndexed { index, row ->
            if (index > 0) box.addView(View(context).apply { setBackgroundColor(context.getColor(R.color.well)) }, LinearLayout.LayoutParams(MATCH_PARENT, 1))
            val sender = Regex("(\\S{2,40}): (.+)", RegexOption.DOT_MATCHES_ALL).matchEntire(row.trim())
            val lines = LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(0, dp(11), 0, dp(11))
            }
            if (sender != null) lines.addView(label(sender.groupValues[1], 12f, R.color.dim))
            lines.addView(label(sender?.groupValues?.get(2) ?: row.trim(), 15f, R.color.ink).apply { setLineSpacing(0f, 1.2f) })
            box.addView(lines)
        }
        content.addView(box, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(14) })
    }

    /** A field with its name above it. */
    fun field(name: String, view: View) {
        if (name.isNotEmpty()) content.addView(label(name, 14f, R.color.ink), LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(8) })
        view.background = shape(R.color.well, 14)
        view.minimumHeight = dp(48)
        view.setPadding(dp(14), dp(10), dp(14), dp(10))
        if (view is TextView) {
            view.setTextColor(context.getColor(R.color.ink))
            view.setHintTextColor(context.getColor(R.color.dim))
            view.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
        }
        content.addView(view, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(6); bottomMargin = dp(6) })
    }

    /** One of several things to choose from. */
    fun choice(words: String, click: () -> Unit) {
        content.addView(button(words, false, click), LinearLayout.LayoutParams(MATCH_PARENT, dp(50)).apply { bottomMargin = dp(8) })
    }

    /** Next to each other, in this order. The main one has the color. */
    fun action(words: String, main: Boolean, click: () -> Unit): Button {
        val button = button(words, main, click)
        buttons.addView(button, LinearLayout.LayoutParams(0, dp(50), 1f).apply { if (buttons.childCount > 0) marginStart = dp(10) })
        return button
    }

    private fun button(words: String, main: Boolean, click: () -> Unit) = Button(context, null, 0, 0).apply {
        text = words
        gravity = Gravity.CENTER
        isClickable = true
        isFocusable = true
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        val states = arrayOf(intArrayOf(-android.R.attr.state_enabled), intArrayOf())
        setTextColor(ColorStateList(states, intArrayOf(context.getColor(R.color.dim), context.getColor(if (main) R.color.on_accent else R.color.ink))))
        background = RippleDrawable(ColorStateList.valueOf(context.getColor(R.color.well)), shape(if (main) R.color.accent else R.color.well, 25), null)
        // It opens where the owner may be typing, and such a tap is no answer.
        setOnClickListener { if (SystemClock.uptimeMillis() - shownAt > 500) click() }
    }

    override fun show() {
        super.show()
        shownAt = SystemClock.uptimeMillis()
    }

    private companion object {
        /** Longer ones are read as a sentence, not at a glance. */
        const val SHORT = 24
    }
}
