package expo.modules.rihaink

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.pow
import kotlin.math.sin
import kotlin.random.Random

class InkMathTest {
  private val random = Random(3)
  private fun wobble() = (random.nextFloat() - 0.5f) * 2.4f

  /** Walks along corners the way a hand would, with a little shake. */
  private fun sketch(vararg xy: Float): FloatArray {
    val out = ArrayList<Float>()
    for (i in 1 until xy.size / 2) for (k in 0 until 40) {
      val t = k / 40f
      out.add(xy[i * 2 - 2] + (xy[i * 2] - xy[i * 2 - 2]) * t + wobble()); out.add(xy[i * 2 - 1] + (xy[i * 2 + 1] - xy[i * 2 - 1]) * t + wobble())
    }
    return out.toFloatArray()
  }

  private fun round(rx: Float, ry: Float) = FloatArray(200) {
    val t = 2 * PI * (it / 2) / 97
    ((if (it % 2 == 0) 200 + rx * cos(t) else 200 + ry * sin(t)) + wobble()).toFloat()
  }

  private fun kind(p: FloatArray) = ShapeRecognizer.recognize(p)?.kind

  @Test fun recognizesHandDrawnShapes() {
    assertEquals(Shape.Kind.LINE, kind(sketch(0f, 0f, 200f, 90f)))
    assertEquals(Shape.Kind.RECTANGLE, kind(sketch(0f, 0f, 180f, 4f, 178f, 100f, 2f, 98f, 1f, 3f)))
    assertEquals(Shape.Kind.TRIANGLE, kind(sketch(100f, 0f, 200f, 160f, 0f, 158f, 98f, 4f)))
    assertEquals(Shape.Kind.ELLIPSE, kind(round(80f, 80f)))
    assertEquals(Shape.Kind.ELLIPSE, kind(round(130f, 60f)))
    assertEquals(Shape.Kind.POLYLINE, kind(sketch(0f, 0f, 100f, 100f, 200f, 0f)))
  }

  /** A closed outline given by angle, sketched from [start] all the way round. */
  private fun outline(start: Double, at: (Double) -> Pair<Double, Double>) = FloatArray(280) {
    val (x, y) = at(start + 2 * PI * (it / 2) / 138)
    ((if (it % 2 == 0) x else y) * 90 + 200 + wobble()).toFloat()
  }

  private fun heart(dip: Double) = { t: Double -> sin(t).pow(3) to -(13 * cos(t) - 5 * dip * cos(2 * t) - 2 * dip * cos(3 * t) - dip * cos(4 * t)) / 16 }

  @Test fun heartsAreHeartsWhereverTheyStart() {
    for (dip in listOf(0.7, 1.0, 1.2)) for (start in listOf(0.0, 1.0, PI, 4.5)) assertEquals(Shape.Kind.HEART, kind(outline(start, heart(dip))))
  }

  @Test fun recognizesCurvyAndPointyShapes() {
    assertEquals(Shape.Kind.DROP, kind(outline(0.0) { t -> sin(t) * sin(t / 2).pow(2) * 0.7 to -cos(t) }))
    assertEquals(Shape.Kind.INFINITY, kind(outline(1.0) { t -> cos(t) to 0.9 * sin(t) * cos(t) }))
    val star = FloatArray(22) { val a = -PI / 2 + it / 2 * PI / 5; (200 + (if (it / 2 % 2 == 0) 100 else 44) * if (it % 2 == 0) cos(a) else sin(a)).toFloat() }
    assertEquals(Shape.Kind.STAR, kind(sketch(*star)))
    assertEquals(Shape.Kind.CROSS, kind(sketch(70f, 0f, 130f, 0f, 130f, 70f, 200f, 70f, 200f, 130f, 130f, 130f, 130f, 200f, 70f, 200f, 70f, 130f, 0f, 130f, 0f, 70f, 70f, 70f, 70f, 0f)))
    assertEquals(Shape.Kind.ARROW, kind(sketch(0f, 100f, 200f, 100f, 160f, 70f, 200f, 100f, 160f, 130f)))
  }

  @Test fun unknownOutlinesKeepTheirForm() {
    val cloud = outline(0.0) { t -> (1 + 0.2 * abs(sin(3.5 * t))).let { it * cos(t) to 0.7 * it * sin(t) } }
    assertEquals(Shape.Kind.FREEFORM, kind(cloud))
    // A house is five corners, but not an even pentagon.
    val house = ShapeRecognizer.recognize(sketch(100f, 0f, 180f, 70f, 180f, 200f, 20f, 200f, 20f, 70f, 98f, 2f))!!
    assertEquals(Shape.Kind.POLYGON, house.kind)
    assertEquals(160f, house.points.filterIndexed { i, _ -> i % 2 == 0 }.let { it.max() - it.min() }, 6f)
  }

  @Test fun smoothBendsBecomeArcsButScribblesDoNot() {
    fun wave(turns: Float) = FloatArray(240) { if (it % 2 == 0) it + 0f else 60 * sin(it / 240f * turns * PI).toFloat() + wobble() }
    assertEquals(Shape.Kind.ARC, kind(wave(1f)))
    assertEquals(Shape.Kind.CURVE, kind(wave(7f)))
  }

  @Test fun joinedLinesAreNotLevelled() {
    val p = ShapeRecognizer.line(0f, 0f, 198f, 4f, target = 200f to 5f).points
    assertEquals(200f, p[p.size - 2], 0.001f)
    assertEquals(5f, p[p.size - 1], 0.001f)
  }

  @Test fun nearlyLevelLinesSnapLevel() {
    val p = ShapeRecognizer.recognize(sketch(0f, 0f, 200f, 6f))!!.points
    assertEquals(p[1], p[p.size - 1], 0.001f)
  }

  private fun straight(length: Int) = FloatArray((length + 1) * STRIDE) {
    when (it % STRIDE) { 0 -> (it / STRIDE).toFloat(); 2 -> 1f; else -> 0f }
  }

  @Test fun eraserCutsAStrokeInTwoAtItsEdge() {
    val pieces = Eraser.cut(straight(100), 50f, 0f, 10f, 0.4f)!!
    assertEquals(2, pieces.size)
    assertEquals(39.5f, pieces[0][pieces[0].size - STRIDE], 0.05f)
    assertEquals(60.5f, pieces[1][0], 0.05f)
  }

  @Test fun eraserCutsBetweenTwoFarApartPoints() {
    val pieces = Eraser.cut(floatArrayOf(0f, 0f, 1f, 0f, 100f, 0f, 1f, 0f), 50f, 0f, 5f, 0.4f)!!
    assertEquals(2, pieces.size)
  }

  @Test fun eraserLeavesMissedStrokesAlone() = assertNull(Eraser.cut(straight(100), 50f, 30f, 10f, 0.4f))

  /** Passes are kept while the stroke is still being drawn, so they must be final by then. */
  @Test fun settledPassesStayAsTheyAre() {
    // Wide ink in tight swings: long tapers, and many points skipped when looking for turns.
    for ((width, swing) in listOf(10f to 30, 30f to 60)) {
      val b = StrokeBuilder(PenSpec(Pen.PENCIL, 0, width, stabilization = 0.6f, tipSharpness = 1f), hasPressure = true)
      val early = (0 until 400).map { i ->
        b.add(abs(i % swing - swing / 2) * 2f, i * 0.1f, 0.5f, i * 4L, 0.1f)
        val points = b.points(false)
        val settled = b.settled(points)
        points.copyOf(settled * STRIDE) to StrokeGeometry.turnarounds(points, settled, width)
      }
      val points = b.points(false)
      val turns = StrokeGeometry.turnarounds(points, b.size, width)
      assertTrue(early.last().second.size > 2)
      for ((settled, found) in early) {
        assertTrue(settled.contentEquals(points.copyOf(settled.size)))
        assertEquals(found, turns.take(found.size))
      }
      // Looking from any pass on finds the same ones after it.
      assertEquals(turns.drop(1), StrokeGeometry.turnarounds(points, b.size, width, turns[0]))
    }
  }

  @Test fun stabilizerCalmsShakeButKeepsBothEnds() {
    fun shake(amount: Float): Float {
      val b = StrokeBuilder(PenSpec(Pen.BALL, 0, 1f, stabilization = amount), hasPressure = false)
      for (i in 0..100) b.add(i.toFloat(), if (i % 2 == 0) 1f else -1f, 0.5f, i * 4L, 0f)
      val p = b.points(finished = false)
      assertEquals(0f, p[0], 0.001f)
      assertEquals(100f, p[p.size - STRIDE], 0.001f)
      return (20..80).maxOf { abs(p[it * STRIDE + 1]) }
    }
    assertTrue(shake(1f) < 0.05f)
    assertTrue(shake(1f) <= shake(0f))
  }

  @Test fun stabilizerFeelsTheSameAtAnyTouchRate() {
    /** Height left of a 400 ms wide bump after full smoothing. */
    fun peak(gapMs: Int): Float {
      val b = StrokeBuilder(PenSpec(Pen.BALL, 0, 1f, stabilization = 1f), hasPressure = false)
      for (t in 0..1200 step gapMs) b.add(t / 10f, if (t in 400..800) 10 * sin((t - 400) / 400.0 * PI).toFloat() else 0f, 0.5f, t.toLong(), 0f)
      val p = b.points(finished = false)
      return (0 until p.size / STRIDE).maxOf { p[it * STRIDE + 1] }
    }
    assertEquals(peak(8), peak(4), 0.2f)
  }

  @Test fun simplifyKeepsCurvesWithinTolerance() {
    val n = 200
    val p = FloatArray(n * STRIDE) {
      val t = (it / STRIDE) / n.toFloat() * PI.toFloat()
      when (it % STRIDE) { 0 -> 50 * cos(t); 1 -> 50 * sin(t); 2 -> 1f; else -> 0f }
    }
    val s = StrokeBuilder.simplify(p, n)
    assertTrue(s.size < p.size / 2)
    for (i in 0 until s.size / STRIDE) assertEquals(50f, hypot(s[i * STRIDE], s[i * STRIDE + 1]), 0.01f)
  }

  /** Byte for byte what version 1 files look like. If this fails, notes on real devices stop opening. */
  @Test fun pageFilesKeepTheirFormat() {
    val pts = floatArrayOf(1.5f, -2f, 0.7f, 0f, 300.25f, 4f, 0.9f, 8f)
    val file = ByteArrayOutputStream().also { raw ->
      DataOutputStream(raw).run {
        writeInt(0x52554E45); writeInt(1); writeInt(1)
        writeByte(0); writeByte(Pen.FOUNTAIN.ordinal); writeInt(-7); writeBoolean(false); writeInt(0)
        writeInt(pts.size); pts.forEach(::writeFloat)
      }
    }.toByteArray()
    val items = PageStore.decode(DataInputStream(ByteArrayInputStream(file)))
    assertTrue((items.single() as Stroke).pts.contentEquals(pts))
    val again = ByteArrayOutputStream().also { PageStore.encode(items, DataOutputStream(it)) }.toByteArray()
    assertTrue(again.contentEquals(file))
  }

  /** The iPad tests open the same files. If this fails, notes stop moving between iPad and Android. */
  @Test fun sharedPageFilesOpen() {
    fun open(name: String) = PageStore.read(java.io.File("../fixtures/$name.ink").also { assertTrue(it.exists()) })
    val (fountain, picture, text, card) = open("page-v1")
    assertTrue((fountain as Stroke).pts.contentEquals(floatArrayOf(10f, 20f, 1.5f, 0f, 60f, 24f, 1.75f, 8f, 110f, 20f, 1.25f, 16f)))
    assertEquals("photo.jpg", (picture as Picture).file)
    assertEquals("Héllo ✏️", (text as TextBox).text)
    assertTrue((card as Stroke).shape && card.pen == Pen.HIGHLIGHTER && card.fill == 0x40FFD15C)
    assertEquals(1.125f, (open("page-v2")[1] as Stroke).nib, 0f)
  }

  @Test fun notesReopenWhereTheyWereLeft() {
    fun layout() = PageLayout().apply { pages = List(5) { PageSpec() }; resize(800f, 1000f) }
    val left = layout().apply { zoom = 1.7f; x = 210f; y = 4321f }
    val corner = left.viewport(left.current)
    val again = layout().apply { show(corner.page, corner.x(0f), corner.y(0f), left.zoom) }
    assertEquals(left.x, again.x, 1f)
    assertEquals(left.y, again.y, 1f)
    assertEquals(left.current, again.current)
  }

  private fun underToolbars(vertical: Boolean, count: Int) = PageLayout().apply {
    this.vertical = vertical; pages = List(count) { PageSpec() }; resize(800f, 1000f); setBars(60f, 80f)
  }

  @Test fun notesStartUnderAFloatingToolbarAndCanBePulledClear() {
    for (count in listOf(1, 3)) for (zoom in listOf(1f, 0.5f)) {
      val layout = underToolbars(vertical = true, count).apply { this.zoom = zoom }
      assertEquals(0f, layout.top(0), 0f)
      layout.y = -20f; layout.clamp(0)
      assertEquals(0f, layout.top(0), 0f)
      layout.y = -50f; layout.clamp(0)
      assertEquals(60f, layout.top(0), 0f)
      layout.show(0, 0f, -60f / layout.scale(0), zoom)
      assertEquals(0f, layout.top(0), 0f)
    }
  }

  @Test fun scrollingBackUpStopsAtTheTop() {
    val layout = underToolbars(vertical = true, 3).apply { y = 700f; startPan(); y = -50f; clamp(0) }
    assertEquals(0f, layout.top(0), 0f)
    layout.startPan(); layout.y = -50f; layout.clamp(0)
    assertEquals(60f, layout.top(0), 0f)
  }

  @Test fun pagesRestInTheMiddleOfAPhone() {
    for (count in listOf(1, 3)) {
      val layout = PageLayout().apply { pages = List(count) { PageSpec() }; resize(400f, 900f); setBars(100f, 80f, centered = true) }
      val middle = (900f - layout.pages[0].height * layout.scale(0)) / 2
      for (i in layout.pages.indices) {
        layout.y = layout.pageY(i); layout.clamp(i)
        assertEquals(middle, layout.top(i), 1f)
        // Toolbars coming and going leave it there, and so does opening the note again.
        layout.setBars(100f, 130f, centered = true); layout.clamp(i)
        assertEquals(middle, layout.top(i), 1f)
        layout.show(i, 0f, -middle / layout.scale(i), 1f)
        assertEquals(middle, layout.top(i), 1f)
      }
      // Too tall to fit, it starts below the toolbar.
      layout.zoom = 3f; layout.y = -50f; layout.clamp(0)
      assertEquals(100f, layout.top(0), 0f)
    }
  }

  @Test fun theLastPageEndsClearOfTheBottomToolbar() {
    for (vertical in listOf(true, false)) {
      val layout = underToolbars(vertical, 3).apply { y = 1e6f; clamp(2) }
      assertEquals(1000f - 80f, layout.top(2) + layout.pages[2].height * layout.scale(2), 1f)
    }
  }

  @Test fun singlePagesSitBetweenFloatingToolbars() {
    val layout = underToolbars(vertical = false, 3)
    assertEquals(60f, layout.top(0), 0f)
    layout.y = layout.pageY(0); layout.setBars(0f, 0f)
    assertEquals(0f, layout.top(0), 0f)
  }

  @Test fun pencilPagesKeepTheirDarknessAndAskForANewerApp() {
    assertEquals(4, Pen.PENCIL.ordinal)
    val drawn = Stroke(Pen.PENCIL, -1, floatArrayOf(1f, 2f, 1.1f, 0f, 9f, 2f, 1.3f, 8f), nib = 1.2f)
    val file = ByteArrayOutputStream().also { PageStore.encode(listOf(drawn, drawn), DataOutputStream(it)) }.toByteArray()
    assertEquals(2, file[7].toInt())
    for (item in PageStore.decode(DataInputStream(ByteArrayInputStream(file)))) {
      val stroke = item as Stroke
      assertEquals(Pen.PENCIL, stroke.pen)
      assertTrue(stroke.pts.contentEquals(drawn.pts))
      assertEquals(1.2f, stroke.nib, 0f)
      assertEquals(1.2f, stroke.recolored(-7).nib, 0f)
    }
  }

  @Test fun pressingAPencilDarkensItMoreThanItWidens() {
    fun width(pen: Pen, pressure: Float) = StrokeBuilder.widthFor(PenSpec(pen, 0, 2f), pressure)
    val soft = width(Pen.PENCIL, 0.15f); val firm = width(Pen.PENCIL, 0.85f)
    assertTrue(firm > soft && firm / soft < 1.3f)
    assertTrue(firm / soft < width(Pen.BRUSH, 0.85f) / width(Pen.BRUSH, 0.15f))
    assertTrue(Pencil.core(firm / 2f) > 3 * Pencil.core(soft / 2f))
    // Fingers land around the middle, which must leave room to go both fainter and darker.
    assertEquals(0.6f, Pencil.core(width(Pen.PENCIL, 0.5f) / 2f), 0.1f)
  }

  @Test fun cleaningUpKeepsTheNewestBackupOfEachDay() {
    val hour = 3_600_000L; val noon = 1_800_000_000_000L / (24 * hour) * (24 * hour) + 12 * hour
    fun at(day: Int, hours: Int) = DriveBackup.Saved("$day/$hours", noon - day * 24 * hour + hours * hour, 1, 1, true)
    val backups = listOf(at(0, 0), at(0, 1), at(0, 2)) + (1..6).map { at(it, 0) }
    assertEquals(setOf("0/0", "0/1", "5/0", "6/0"), DriveBackup.outdated(backups).map { it.id }.toSet())
  }
}
