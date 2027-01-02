package expo.modules.rihaink

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.view.View
import androidx.core.graphics.PathParser
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * An icon from `icons.ts` in one view that draws straight to the screen. As SVG each one took about five views and a
 * bitmap, which was the slowest part of opening a note.
 */
class IconView(context: Context) : View(context) {
  /** In the format of `scripts/icons.ts`. */
  var shapes = ""
    set(value) { field = value; invalidate() }
  var color = Color.BLACK
    set(value) { field = value; invalidate() }

  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    strokeWidth = 1.5f
    strokeCap = Paint.Cap.ROUND
    strokeJoin = Paint.Join.ROUND
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val scale = min(width, height) / GRID
    canvas.scale(scale, scale)
    for (shape in ready.getOrPut(shapes) { shapes.split('|').filter { it.isNotEmpty() }.map(::Shape) }) {
      paint.style = if (shape.stroke) Paint.Style.STROKE else Paint.Style.FILL
      paint.color = color
      if (shape.half) paint.alpha = (Color.alpha(color) * 0.5f).roundToInt()
      canvas.drawPath(shape.path, paint)
    }
  }

  private class Shape(text: String) {
    val stroke = text[0] == 's'
    val half = text[1] == '2'
    val path: Path = PathParser.createPathFromPathData(text.substring(if (half) 2 else 1)).apply {
      fillType = if (text[0] == 'e') Path.FillType.EVEN_ODD else Path.FillType.WINDING
    }
  }

  private companion object {
    /** Solar icons are drawn on 24 by 24. */
    const val GRID = 24f
    /** Only used while drawing. Never more than the app has icons. */
    val ready = HashMap<String, List<Shape>>()
  }
}
