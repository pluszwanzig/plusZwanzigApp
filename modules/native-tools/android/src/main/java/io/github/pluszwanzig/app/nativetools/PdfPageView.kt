package io.github.pluszwanzig.app.nativetools

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.RectF
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.widget.ImageView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import java.io.File

/**
 * Shows a PDF page unchanged, rendered by the Android PdfRenderer, with zoom and panning.
 * Nothing is drawn over the page.
 */
class PdfPageView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val image = ImageView(context).apply {
    scaleType = ImageView.ScaleType.MATRIX
    setBackgroundColor(Color.WHITE)
  }
  private val m = Matrix()
  private var bitmap: Bitmap? = null
  private var uri: String? = null
  private var page = 0
  private var baseScale = 1f
  private var scale = 1f
  private val maxScale = 6f

  init {
    addView(image, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
  }

  fun setSource(u: String?) {
    if (u == uri) return
    uri = u
    render()
  }

  fun setPage(p: Int) {
    if (p == page) return
    page = p
    render()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    image.layout(0, 0, w, h)
    if (bitmap == null) render() else fit()
  }

  /** Renders at twice the view width so the barcode stays sharp when zoomed in. */
  private fun render() {
    val u = uri ?: return
    if (width == 0) return
    val path = Uri.parse(u).path ?: return
    ParcelFileDescriptor.open(File(path), ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
      PdfRenderer(pfd).use { r ->
        r.openPage(page).use { p ->
          val targetW = width * 2
          val targetH = (targetW.toFloat() * p.height / p.width).toInt()
          val bmp = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888)
          bmp.eraseColor(Color.WHITE)
          p.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
          bitmap?.recycle()
          bitmap = bmp
          image.setImageBitmap(bmp)
        }
      }
    }
    fit()
  }

  private fun fit() {
    val b = bitmap ?: return
    baseScale = minOf(width.toFloat() / b.width, height.toFloat() / b.height)
    scale = 1f
    m.reset()
    m.postScale(baseScale, baseScale)
    m.postTranslate((width - b.width * baseScale) / 2f, 0f)
    image.imageMatrix = m
  }

  private fun clamp() {
    val b = bitmap ?: return
    val r = RectF(0f, 0f, b.width.toFloat(), b.height.toFloat())
    m.mapRect(r)
    var dx = 0f
    var dy = 0f
    if (r.width() <= width) dx = (width - r.width()) / 2f - r.left
    else if (r.left > 0) dx = -r.left
    else if (r.right < width) dx = width - r.right
    if (r.height() <= height) dy = -r.top
    else if (r.top > 0) dy = -r.top
    else if (r.bottom < height) dy = height - r.bottom
    m.postTranslate(dx, dy)
    image.imageMatrix = m
  }

  private val scaler = ScaleGestureDetector(context, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
    override fun onScale(d: ScaleGestureDetector): Boolean {
      val next = (scale * d.scaleFactor).coerceIn(1f, maxScale)
      val f = next / scale
      scale = next
      m.postScale(f, f, d.focusX, d.focusY)
      clamp()
      return true
    }
  })

  private val gestures = GestureDetector(context, object : GestureDetector.SimpleOnGestureListener() {
    override fun onScroll(e1: MotionEvent?, e2: MotionEvent, dx: Float, dy: Float): Boolean {
      m.postTranslate(-dx, -dy)
      clamp()
      return true
    }

    override fun onDoubleTap(e: MotionEvent): Boolean {
      if (scale > 1f) fit() else {
        scale = 2.5f
        m.postScale(2.5f, 2.5f, e.x, e.y)
        clamp()
      }
      return true
    }
  })

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    parent?.requestDisallowInterceptTouchEvent(scale > 1f)
    scaler.onTouchEvent(event)
    gestures.onTouchEvent(event)
    return true
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    image.setImageDrawable(null)
    bitmap?.recycle()
    bitmap = null
  }
}
