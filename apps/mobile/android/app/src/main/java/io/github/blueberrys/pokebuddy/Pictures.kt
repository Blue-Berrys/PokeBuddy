package io.github.blueberrys.pokebuddy

import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import androidx.core.content.IntentCompat
import java.io.File
import java.io.IOException
import java.util.UUID
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt
import org.json.JSONObject

/**
 * Pictures the owner picks, pastes or shares. The app keeps its own small copy, so it needs no permission for the
 * gallery, and what a camera adds, such as the place, is left behind (docs/adr/0018-pictures-are-files.md).
 */
object Pictures {
    /** For one message. Node has the same number. */
    const val MOST = 4
    private const val LONGEST = 4096
    /** Enough to read the screenshot of a phone. */
    private const val PIXELS = 3_000_000.0

    /** What another app shares. It may not point to files of this app, which only this app can read. */
    fun shared(context: Context, intent: Intent): List<Uri> {
        val list = if (intent.action == Intent.ACTION_SEND_MULTIPLE) {
            IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
        } else {
            listOfNotNull(IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java))
        }
        return list.filter { foreign(context, it) }
    }

    /** What the owner copied in another app. Android tells the owner that the clipboard was read. */
    fun copied(context: Context): List<Uri> {
        val clip = context.getSystemService(ClipboardManager::class.java).primaryClip ?: return emptyList()
        return (0 until clip.itemCount).mapNotNull { clip.getItemAt(it).uri }.filter { foreign(context, it) }
    }

    private fun foreign(context: Context, uri: Uri): Boolean =
        uri.scheme == "content" && uri.authority?.startsWith(context.packageName) == false

    /** Not on the main thread. Throws when it is no picture. */
    fun save(context: Context, uri: Uri): JSONObject {
        val picture = onWhite(decode(context, uri))
        val id = UUID.randomUUID().toString()
        val file = File(File(context.filesDir, "pictures").apply { mkdirs() }, "$id.jpg")
        file.outputStream().use { if (!picture.compress(Bitmap.CompressFormat.JPEG, 85, it)) throw IOException("The picture was not saved") }
        return JSONObject().put("id", id).put("path", file.path)
    }

    private fun scale(width: Int, height: Int): Double =
        min(1.0, min(LONGEST.toDouble() / max(width, height), sqrt(PIXELS / (width.toDouble() * height))))

    private fun decode(context: Context, uri: Uri): Bitmap {
        val resolver = context.contentResolver
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, uri)) { decoder, info, _ ->
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                val scale = scale(info.size.width, info.size.height)
                if (scale < 1) decoder.setTargetSize(max(1, (info.size.width * scale).toInt()), max(1, (info.size.height * scale).toInt()))
            }
        }
        val open = { resolver.openInputStream(uri) ?: throw IOException("The picture cannot be read") }
        val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        open().use { BitmapFactory.decodeStream(it, null, size) }
        if (size.outWidth <= 0 || size.outHeight <= 0) throw IOException("This is not a picture")
        val scale = scale(size.outWidth, size.outHeight)
        val options = BitmapFactory.Options().apply { inSampleSize = max(1, (1 / scale).toInt()) }
        val picture = open().use { BitmapFactory.decodeStream(it, null, options) } ?: throw IOException("This is not a picture")
        // Older systems do not turn it the way the camera was held.
        val turn = when (open().use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, 0) }) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> 0f
        }
        val rest = scale(picture.width, picture.height).toFloat()
        val change = Matrix().apply {
            postScale(rest, rest)
            postRotate(turn)
        }
        return Bitmap.createBitmap(picture, 0, 0, picture.width, picture.height, change, true)
    }

    /** A JPEG has no transparent parts; they would become black. */
    private fun onWhite(picture: Bitmap): Bitmap {
        if (!picture.hasAlpha()) return picture
        val result = Bitmap.createBitmap(picture.width, picture.height, Bitmap.Config.ARGB_8888)
        Canvas(result).apply {
            drawColor(Color.WHITE)
            drawBitmap(picture, 0f, 0f, null)
        }
        return result
    }
}
