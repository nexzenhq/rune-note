package expo.modules.rihaink

import android.content.Context
import android.graphics.BlendMode
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import android.view.View
import androidx.annotation.RequiresApi
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import kotlin.math.ceil

/** How strongly menus blur what is behind them, in dp. The same number as a blur in CSS and Figma. */
private const val MENU_BLUR = 7.7f

@RequiresApi(Build.VERSION_CODES.S)
internal fun blurEffect(density: Float, strength: Float = MENU_BLUR): RenderEffect {
  // Android turns a radius into a sigma of 0.57735 * radius + 0.5.
  val radius = (strength * density - 0.5f) / 0.57735f
  return RenderEffect.createBlurEffect(radius, radius, Shader.TileMode.CLAMP)
}

/** The blur is worked out on a picture this many times smaller, which nobody can see and is far less work. */
private const val SHRINK = 2

/** Blurs in one direction, and less and less from `start` to `end`. Where hardly any blur is left, the sharp page takes over. */
private const val PROGRESSIVE = """
  uniform shader content;
  uniform float start;
  uniform float end;
  uniform float sigma;
  uniform float2 direction;
  half4 main(float2 at) {
    float s = sigma * (1 - smoothstep(start, end, at.y));
    half4 sum = content.eval(at);
    float total = 1;
    for (int i = 1; i <= 11; i++) {
      float x = float(i) / 4.4;
      float weight = exp(-0.5 * x * x);
      float2 off = direction * x * s;
      sum += (content.eval(float2(at.x - off.x, max(at.y - off.y, 0.5))) + content.eval(float2(at.x + off.x, min(at.y + off.y, end - 0.5)))) * weight;
      total += 2 * weight;
    }
    return sum / total * smoothstep(0, 1, s);
  }
"""

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private fun progressiveBlur(start: Float, end: Float, sigma: Float): RenderEffect {
  fun along(x: Float, y: Float) = RenderEffect.createRuntimeShaderEffect(
    RuntimeShader(PROGRESSIVE).apply {
      setFloatUniform("start", start); setFloatUniform("end", end); setFloatUniform("sigma", sigma); setFloatUniform("direction", x, y)
    }, "content")
  return RenderEffect.createChainEffect(along(0f, 1f), along(1f, 0f))
}

/** For Android 12, which has no shaders of our own: one blur that fades into the sharp page. */
@RequiresApi(Build.VERSION_CODES.S)
private fun fadedBlur(start: Float, end: Float, blur: RenderEffect): RenderEffect {
  val mask = LinearGradient(0f, start, 0f, end, Color.BLACK, Color.TRANSPARENT, Shader.TileMode.CLAMP)
  return RenderEffect.createBlendModeEffect(blur, RenderEffect.createShaderEffect(mask), BlendMode.DST_IN)
}

/**
 * Blurs the top and bottom of what is inside it, less and less towards the middle, and keeps up while that scrolls.
 * Nothing is drawn again for it: the children are recorded once and the graphics chip replays them, so a stroke does
 * not wait. Before Android 12 there is no blur.
 */
class EdgeBlurView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  /** In dp. `height` is 0 for none, and `fade` is how much of that, on the side of the middle, goes from blurred to sharp. */
  data class Edge(val height: Float = 0f, val fade: Float = 0f)
  data class Props(val top: Edge = Edge(), val bottom: Edge = Edge(), val strength: Float = 0f)
  var next = Props()
  private var props = Props()
  private val page = RenderNode("page")
  private val top = RenderNode("top")
  private val bottom = RenderNode("bottom")

  fun applyProps() {
    if (next == props) return
    props = next
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      top.setRenderEffect(effect(props.top))
      bottom.setRenderEffect(effect(props.bottom))
    }
    invalidate()
  }

  @RequiresApi(Build.VERSION_CODES.S)
  private fun effect(edge: Edge): RenderEffect? {
    if (edge.height <= 0) return null
    val dp = resources.displayMetrics.density / SHRINK
    val start = (edge.height - edge.fade) * dp
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) progressiveBlur(start, edge.height * dp, props.strength * dp)
    else fadedBlur(start, edge.height * dp, blurEffect(dp, props.strength))
  }

  private val blurs get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && (props.top.height > 0 || props.bottom.height > 0)

  // React Native places the children. The layout that Expo's views are based on would shrink them to nothing.
  override fun onMeasure(widthSpec: Int, heightSpec: Int) =
    setMeasuredDimension(MeasureSpec.getSize(widthSpec), MeasureSpec.getSize(heightSpec))
  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  /** Something inside changed or scrolled. Android would redraw only that, and the blur would show the past. */
  override fun onDescendantInvalidated(child: View, target: View) {
    super.onDescendantInvalidated(child, target)
    if (blurs) invalidate()
  }

  override fun dispatchDraw(canvas: Canvas) {
    if (!blurs || !canvas.isHardwareAccelerated) return super.dispatchDraw(canvas)
    page.setPosition(0, 0, width, height)
    super.dispatchDraw(page.beginRecording())
    page.endRecording()
    canvas.drawRenderNode(page)
    if (props.top.height > 0) drawBlurred(canvas, top, props.top)
    if (props.bottom.height > 0) {
      // Upside down, and the page in it too, so that both edges are blurred in the same way.
      canvas.save()
      canvas.scale(1f, -1f, 0f, height / 2f)
      drawBlurred(canvas, bottom, props.bottom) { scale(1f, -1f, 0f, this@EdgeBlurView.height / 2f) }
      canvas.restore()
    }
  }

  private fun drawBlurred(canvas: Canvas, node: RenderNode, edge: Edge, turn: Canvas.() -> Unit = {}) {
    val strip = edge.height * resources.displayMetrics.density
    node.setPosition(0, 0, ceil(width / SHRINK.toFloat()).toInt(), ceil(strip / SHRINK).toInt())
    // Without the background, the edges of what is inside would glow instead of blur.
    node.beginRecording().apply {
      scale(1f / SHRINK, 1f / SHRINK)
      turn()
      background?.draw(this)
      drawRenderNode(page)
    }
    node.endRecording()
    canvas.save()
    canvas.scale(SHRINK.toFloat(), SHRINK.toFloat())
    canvas.drawRenderNode(node)
    canvas.restore()
  }
}
