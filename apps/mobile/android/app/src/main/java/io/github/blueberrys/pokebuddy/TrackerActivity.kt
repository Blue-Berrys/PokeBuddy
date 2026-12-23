package io.github.blueberrys.pokebuddy

import android.app.Activity
import android.app.AlertDialog
import android.app.DatePickerDialog
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputFilter
import android.text.InputType
import android.view.View
import android.view.WindowManager
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import java.util.Calendar
import java.util.Locale
import java.util.UUID
import org.json.JSONObject

/** The small windows of a widget, which itself cannot take text: record an entry, or choose a tracker. */
class TrackerActivity : Activity() {
    private val main = Handler(Looper.getMainLooper())
    private var dialog: AlertDialog? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val trackers = TrackerWidget.trackers(this)
        if (intent.hasExtra(WIDGET)) return choose(trackers, intent.getIntExtra(WIDGET, 0))
        val tracker = trackers.find { it.getString("id") == intent.getStringExtra(TrackerWidget.TRACKER) }
        if (tracker == null) finish() else record(tracker)
    }

    override fun onDestroy() {
        main.removeCallbacksAndMessages(null)
        dialog?.setOnDismissListener(null)
        dialog?.dismiss()
        super.onDestroy()
    }

    private fun choose(trackers: List<JSONObject>, widget: Int) {
        val builder = AlertDialog.Builder(this).setTitle(R.string.widget_choose_title)
        if (trackers.isEmpty()) {
            builder.setMessage(R.string.widget_none)
        } else {
            builder.setItems(trackers.map { it.getString("name") }.toTypedArray()) { _, index ->
                TrackerWidget.choose(this, widget, trackers[index].getString("id"))
            }
        }
        show(builder.setNegativeButton(R.string.cancel, null).create())
    }

    private fun record(tracker: JSONObject) {
        val fields = tracker.getJSONArray("fields")
        val form = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val margin = (24 * resources.displayMetrics.density).toInt()
            setPadding(margin, margin / 3, margin, 0)
        }
        // Node fills in the calculated ones.
        val inputs = (0 until fields.length()).map(fields::getJSONObject).filter { !it.has("formula") }.map { field ->
            val name = field.getString("name")
            val label = if (field.has("unit")) "$name（${field.getString("unit")}）" else name
            val (view, read) = input(field.getString("type"))
            view.contentDescription = label
            form.addView(TextView(this).apply { text = label })
            form.addView(view)
            Triple(name, view, read)
        }
        val problem = TextView(this).apply { visibility = View.GONE }
        form.addView(problem)
        val fail = { text: String ->
            problem.text = text
            problem.visibility = View.VISIBLE
        }
        val dialog = AlertDialog.Builder(this)
            .setTitle(tracker.getString("name"))
            .setView(ScrollView(this).apply { addView(form) })
            .setPositiveButton(R.string.save, null)
            .setNegativeButton(R.string.cancel, null)
            .create()
        show(dialog)
        (inputs.first().second as? EditText)?.takeIf { it.isFocusable }?.let {
            it.requestFocus()
            dialog.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE)
        }

        // The same id for every try, so that a try after a late answer does not record twice.
        val id = UUID.randomUUID().toString()
        val save = dialog.getButton(AlertDialog.BUTTON_POSITIVE)
        // Set here, because a listener of the builder would close the window before Node has answered.
        save.setOnClickListener {
            val values = JSONObject()
            for ((name, _, read) in inputs) read()?.let { values.put(name, it) }
            if (values.length() == 0) return@setOnClickListener fail(getString(R.string.record_empty))
            save.isEnabled = false
            problem.visibility = View.GONE
            val late = Runnable {
                save.isEnabled = true
                fail(getString(R.string.record_late))
            }
            main.postDelayed(late, 15_000)
            NodeRuntime.record(id, tracker.getString("id"), System.currentTimeMillis(), values) { ok, text ->
                main.post {
                    if (isDestroyed) return@post
                    main.removeCallbacks(late)
                    save.isEnabled = true
                    if (!ok) return@post fail(getString(R.string.record_failed, text))
                    Toast.makeText(this, R.string.recorded, Toast.LENGTH_SHORT).show()
                    dialog.dismiss()
                }
            }
        }
    }

    /** The view of a field, and how to read its value; null when it is empty. */
    private fun input(type: String): Pair<View, () -> Any?> {
        if (type == "check") {
            val choices = listOf(R.string.check_none, R.string.check_yes, R.string.check_no).map(::getString)
            val spinner = Spinner(this)
            spinner.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, choices)
            return spinner to { arrayOf(null, true, false)[spinner.selectedItemPosition] }
        }
        val text = EditText(this)
        when (type) {
            "number" -> text.inputType =
                InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL or InputType.TYPE_NUMBER_FLAG_SIGNED
            "date" -> {
                text.isFocusable = false
                text.setOnClickListener {
                    val now = Calendar.getInstance()
                    val picked = DatePickerDialog.OnDateSetListener { _, year, month, day ->
                        text.setText(String.format(Locale.ROOT, "%04d-%02d-%02d", year, month + 1, day))
                    }
                    DatePickerDialog(this, picked, now.get(Calendar.YEAR), now.get(Calendar.MONTH), now.get(Calendar.DAY_OF_MONTH)).show()
                }
            }
            else -> {
                text.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
                text.filters = arrayOf(InputFilter.LengthFilter(500))
            }
        }
        return text to {
            val value = text.text.toString().trim()
            // "-" and "." can be typed, but are no numbers.
            if (type == "number") value.toDoubleOrNull()?.takeIf(Double::isFinite) else value.ifEmpty { null }
        }
    }

    private fun show(dialog: AlertDialog) {
        this.dialog = dialog
        dialog.setOnDismissListener { finish() }
        dialog.show()
    }

    companion object {
        private const val WIDGET = "widget"

        private fun window(context: Context, kind: String, id: String) =
            Intent(context, TrackerActivity::class.java)
                // Different data, or the system would take all of them for one intent.
                .setData(Uri.fromParts(kind, id, null))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)

        fun record(context: Context, tracker: String): Intent = window(context, "tracker", tracker).putExtra(TrackerWidget.TRACKER, tracker)

        fun choose(context: Context, widget: Int): Intent = window(context, "widget", widget.toString()).putExtra(WIDGET, widget)
    }
}
