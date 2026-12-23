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
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * A native window at the bottom of the screen, in the look of the page. It draws everything itself,
 * because the dialogs of the system look different on each phone.
 */
class Sheet(activity: Activity, title: String, caption: String = "") : Dialog(activity, R.style.AppTheme_Sheet) {
    private val density = activity.resources.displayMetrics.density
    private val content = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }
    private val buttons = LinearLayout(activity)
    private var shownAt = 0L

    init {
        val box = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(20))
        }
        if (caption.isNotEmpty()) box.addView(label(caption, 13f, R.color.dim))
        box.addView(label(title, 21f, R.color.ink).apply { typeface = Typeface.DEFAULT_BOLD })
        // A long text scrolls, and the buttons stay on the screen.
        box.addView(ScrollView(activity).apply { addView(content) }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT, 1f).apply { topMargin = dp(12) })
        box.addView(buttons, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(20) })
        setContentView(box)
        window?.run {
            setGravity(Gravity.BOTTOM)
            setLayout(minOf(activity.resources.displayMetrics.widthPixels, dp(560)), WRAP_CONTENT)
            setBackgroundDrawable(InsetDrawable(shape(R.color.surface, 28), dp(12)))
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

    fun text(words: String): TextView = label(words, 16f, R.color.ink).apply { setLineSpacing(0f, 1.25f) }.also(content::addView)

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
}
