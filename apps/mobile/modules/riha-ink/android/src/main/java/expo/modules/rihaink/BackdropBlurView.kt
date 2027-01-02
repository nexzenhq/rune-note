package expo.modules.rihaink

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RenderNode
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import android.view.ViewTreeObserver
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/**
 * Shows the app behind a menu, out of focus. Before Android 12 it shows nothing. The menu has a window of its own and nothing moves
 * behind it, so one small picture of the app's window is enough, and the canvas does not have to take part.
 */
class BackdropBlurView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private var picture: Bitmap? = null
  /** React Native resets an effect on the view itself. */
  private val blurred = RenderNode("backdrop")
  private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
  private var drawnAt = Pair(0, 0)
  /** The menu can move after the picture was drawn, which does not redraw this view by itself. */
  private val onPreDraw = ViewTreeObserver.OnPreDrawListener {
    if (picture != null && place() != drawnAt) invalidate()
    true
  }

  init {
    setWillNotDraw(false)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      blurred.setRenderEffect(blurEffect(resources.displayMetrics.density))
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    viewTreeObserver.addOnPreDrawListener(onPreDraw)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) capture()
  }

  override fun onDetachedFromWindow() {
    viewTreeObserver.removeOnPreDrawListener(onPreDraw)
    picture = null
    super.onDetachedFromWindow()
  }

  private fun capture() {
    val window = appContext.currentActivity?.window ?: return
    val app = window.decorView
    if (app.width < SHRINK || app.height < SHRINK) return
    val small = Bitmap.createBitmap(app.width / SHRINK, app.height / SHRINK, Bitmap.Config.ARGB_8888)
    // Throws when the app has no surface, such as while it goes to the background. The menu's own colour is enough then.
    runCatching {
      PixelCopy.request(window, small, { result ->
        if (result == PixelCopy.SUCCESS && isAttachedToWindow) { picture = small; invalidate() }
      }, Handler(Looper.getMainLooper()))
    }
  }

  /** Where this view is in the app's window. */
  private fun place(): Pair<Int, Int> {
    val here = IntArray(2); val app = IntArray(2)
    getLocationOnScreen(here)
    appContext.currentActivity?.window?.decorView?.getLocationOnScreen(app)
    return Pair(here[0] - app[0], here[1] - app[1])
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val picture = picture ?: return
    drawnAt = place()
    blurred.setPosition(0, 0, width, height)
    blurred.beginRecording().apply {
      translate(-drawnAt.first.toFloat(), -drawnAt.second.toFloat())
      scale(SHRINK.toFloat(), SHRINK.toFloat())
      drawBitmap(picture, 0f, 0f, paint)
    }
    blurred.endRecording()
    canvas.drawRenderNode(blurred)
  }

  private companion object {
    const val SHRINK = 4
  }
}
