package expo.modules.rihaink

import android.app.Activity
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Matrix
import android.net.Uri
import android.provider.MediaStore
import android.provider.OpenableColumns
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID
import kotlin.math.max
import kotlin.math.min

private class RihaError(message: String) : CodedException(message)

class RihaInkModule : Module() {
  private val context: Context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("RihaInk")
    Events("onUpdateProgress")

    OnCreate {
      PageStore.init(context.applicationContext)
      PDFBoxResourceLoader.init(context.applicationContext)
    }
    OnActivityEntersBackground { runCatching { PageStore.flush() } }

    // Page files

    AsyncFunction("flushPages") { -> PageStore.flush() }
    AsyncFunction("copyPages") { pairs: List<List<String>> -> pairs.forEach { (from, to) -> PageStore.copy(from, to) } }
    AsyncFunction("closeDocument") { id: String, pageIds: List<String> ->
      History.close(id)
      PageStore.forget(pageIds)
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("deletePages") { ids: List<String> -> ids.forEach(PageStore::delete) }
    AsyncFunction("deleteAssets") { names: List<String> ->
      Pdfs.close(); Recognizer.closePdf()
      names.forEach { PageStore.asset(it).delete() }
    }

    /** Path of a cached picture of the page. A new one is drawn only when the page changed. */
    AsyncFunction("thumbnail") Coroutine { spec: PageSpec, width: Int -> withContext(Dispatchers.Default) { thumbnail(spec, width) } }

    // Imports

    AsyncFunction("importPdf") Coroutine { uri: String -> withContext(Dispatchers.IO) { importPdf(Uri.parse(uri)) } }
    AsyncFunction("importPicture") Coroutine { uri: String -> withContext(Dispatchers.IO) { importPicture(Uri.parse(uri)) } }

    // Exports

    AsyncFunction("exportPdf") Coroutine { pages: List<PageSpec>, title: String ->
      withContext(Dispatchers.IO) { shareFile(title, "pdf").also { Exporter.pdf(pages, it) }.let { Uri.fromFile(it).toString() } }
    }
    AsyncFunction("exportPicture") Coroutine { spec: PageSpec, title: String ->
      withContext(Dispatchers.IO) {
        shareFile(title, "png").also { Exporter.png(PageRenderer().snapshot(spec, 2000), it) }.let { Uri.fromFile(it).toString() }
      }
    }

    AsyncFunction("saveToDownloads") Coroutine { uri: String, mimeType: String -> withContext(Dispatchers.IO) { saveToDownloads(Uri.parse(uri), mimeType) } }

    // Reading

    AsyncFunction("isLanguageReady") Coroutine { tag: String -> Recognizer.isReady(tag) }
    AsyncFunction("downloadLanguage") Coroutine { tag: String -> Recognizer.download(tag) }
    AsyncFunction("readPrinted") Coroutine { spec: PageSpec ->
      withContext(Dispatchers.Default) { Recognizer.printed(spec).map { it.toMap() } }
    }
    AsyncFunction("readHandwriting") Coroutine { pageId: String, tag: String ->
      withContext(Dispatchers.Default) { Recognizer.handwriting(PageStore.load(pageId), tag).map { it.toMap() } }
    }

    // Elements

    AsyncFunction("listElements") Coroutine { -> withContext(Dispatchers.IO) { listElements() } }
    AsyncFunction("deleteElement") { id: String -> PageStore.safe(id).let { File(PageStore.elementsDir, "$it.ink").delete() } }

    // Backup

    AsyncFunction("createBackup") Coroutine { library: String, title: String -> withContext(Dispatchers.IO) { createBackup(library, title) } }
    AsyncFunction("restoreBackup") Coroutine { uri: String -> withContext(Dispatchers.IO) { restoreBackup(Uri.parse(uri)) } }

    // Google Drive

    AsyncFunction("driveStatus") { -> DriveBackup.status(context) }
    AsyncFunction("connectDrive") Coroutine { -> online { connectDrive() } }
    AsyncFunction("disconnectDrive") Coroutine { -> DriveBackup.disconnect(context.applicationContext) }
    AsyncFunction("planDriveBackup") { library: String -> DriveBackup.plan(context.applicationContext, library) }
    AsyncFunction("backUpToDrive") Coroutine { -> online { DriveBackup.backUp(context.applicationContext, onlyIfChanged = false) } }
    AsyncFunction("driveBackups") Coroutine { -> online { DriveBackup.backups(context.applicationContext).map { it.toMap() } } }
    AsyncFunction("restoreFromDrive") Coroutine { id: String ->
      online { DriveBackup.restore(context.applicationContext, id) } ?: throw RihaError("This is not a Riha Notes backup")
    }

    // Updates

    AsyncFunction("newerVersion") Coroutine { -> Updates.newer(context.applicationContext)?.let { mapOf("version" to it.version, "size" to it.size.toDouble()) } }
    AsyncFunction("planUpdates") { mode: String -> Updates.plan(context.applicationContext, mode) }
    AsyncFunction("allowUpdates") { -> if (!Updates.mayInstall(context)) currentActivity().startActivity(Updates.permissionScreen(context)) }
    AsyncFunction("installUpdate") Coroutine { -> installUpdate() }

    OnActivityResult { _, (code, result, data) ->
      if (code == LOGIN_CODE) { login?.complete(data.takeIf { result == Activity.RESULT_OK }); login = null }
    }

    View(InkEditorView::class) {
      Events(
        "onHistoryChange", "onPageChange", "onRest", "onPageSaved", "onSelectionChange", "onEmptyTap", "onPullPastEnd", "onToolFinished",
        "onTap", "onTextEditing", "onStylus", "onEraserToggle",
      )
      Prop("documentId") { view: InkEditorView, id: String -> view.next.documentId = id }
      Prop("initialPage") { view: InkEditorView, index: Int -> view.next.initialPage = index }
      Prop("initialPosition") { view: InkEditorView, position: Position? -> view.next.initialPosition = position }
      Prop("vertical") { view: InkEditorView, vertical: Boolean -> view.next.vertical = vertical }
      Prop("pages") { view: InkEditorView, pages: List<PageSpec> -> view.next.pages = pages }
      Prop("tool") { view: InkEditorView, tool: ToolSpec -> view.next.tool = tool }
      Prop("barTop") { view: InkEditorView, height: Float -> view.next.barTop = height }
      Prop("barBottom") { view: InkEditorView, height: Float -> view.next.barBottom = height }
      Prop("centered") { view: InkEditorView, centered: Boolean -> view.next.centered = centered }
      Prop("zoomWindow") { view: InkEditorView, open: Boolean -> view.next.zoomWindow = open }
      OnViewDidUpdateProps { view: InkEditorView -> view.applyProps() }
      Prop("fingerDraws") { view: InkEditorView, on: Boolean -> view.fingerDraws = on }
      Prop("highlights") { view: InkEditorView, marks: List<Highlight> -> view.highlights = marks }
      Prop("accent") { view: InkEditorView, color: Int -> view.accent = color }
      OnViewDestroys { view: InkEditorView -> view.destroy() }

      AsyncFunction("undo") { view: InkEditorView -> view.undo() }
      AsyncFunction("redo") { view: InkEditorView -> view.redo() }
      AsyncFunction("goToPage") { view: InkEditorView, index: Int, animated: Boolean -> view.goToPage(index, animated) }
      AsyncFunction("clearPage") { view: InkEditorView, inkOnly: Boolean -> view.clearPage(inkOnly) }
      AsyncFunction("zoomWindowStep") { view: InkEditorView, direction: String -> view.zoomWindowStep(direction) }
      AsyncFunction("selectionAction") { view: InkEditorView, name: String, color: Int? -> view.selectionAction(name, color) }
      AsyncFunction("colorAt") { view: InkEditorView, x: Float, y: Float, promise: Promise ->
        val dp = view.resources.displayMetrics.density
        view.colorAt(x * dp, y * dp) { promise.resolve(it) }
      }
      AsyncFunction("paste") { view: InkEditorView, x: Float?, y: Float? ->
        // Copies get new identities, so pasting twice gives two separate things.
        view.insert(InkClipboard.items.map { it.transformed(Matrix()) }, x, y, false)
      }
      AsyncFunction("insertPicture") { view: InkEditorView, file: String, width: Float, height: Float -> view.insertPicture(file, width, height) }
      AsyncFunction("insertElement") { view: InkEditorView, id: String ->
        val saved = File(PageStore.elementsDir, "${PageStore.safe(id)}.ink")
        view.insert(if (saved.exists()) PageStore.read(saved) else BuiltInElements.fresh(id), null, null, true)
      }
      AsyncFunction("insertText") { view: InkEditorView, text: String -> view.insertText(text) }
      AsyncFunction("saveSelectionAsElement") { view: InkEditorView ->
        val items = view.selectedItems()
        if (items.isNotEmpty()) PageStore.write(File(PageStore.elementsDir, "${System.currentTimeMillis()}.ink"), items)
      }
      AsyncFunction("shareSelection") { view: InkEditorView ->
        view.selectionSnapshot()?.let { bitmap -> shareFile("Selection", "png").also { Exporter.png(bitmap, it) }.let { Uri.fromFile(it).toString() } }
      }
      AsyncFunction("readSelection") { view: InkEditorView, tag: String, promise: Promise ->
        val items = view.selectedItems()
        appContext.backgroundCoroutineScope.launch {
          runCatching { Recognizer.handwriting(items, tag).joinToString("\n") { it.text } }
            .fold({ promise.resolve(it) }, { promise.reject(RihaError("Could not read the handwriting")) })
        }
      }
    }

    // After the canvas, as JS gets the first view when it does not ask for one by name.
    View(BackdropBlurView::class) { Name("BackdropBlur") }
    View(IconView::class) {
      Name("Icon")
      Prop("shapes") { view: IconView, shapes: String -> view.shapes = shapes }
      Prop("color") { view: IconView, color: Int -> view.color = color }
    }
    View(EdgeBlurView::class) {
      Name("EdgeBlur")
      Prop("topHeight") { view: EdgeBlurView, height: Float -> view.next = view.next.run { copy(top = top.copy(height = height)) } }
      Prop("topFade") { view: EdgeBlurView, fade: Float -> view.next = view.next.run { copy(top = top.copy(fade = fade)) } }
      Prop("bottomHeight") { view: EdgeBlurView, height: Float -> view.next = view.next.run { copy(bottom = bottom.copy(height = height)) } }
      Prop("bottomFade") { view: EdgeBlurView, fade: Float -> view.next = view.next.run { copy(bottom = bottom.copy(fade = fade)) } }
      Prop("strength") { view: EdgeBlurView, strength: Float -> view.next = view.next.copy(strength = strength) }
      OnViewDidUpdateProps { view: EdgeBlurView -> view.applyProps() }
    }
  }

  private fun thumbnail(spec: PageSpec, width: Int): String {
    val dir = File(PageStore.cacheDir, "thumbs").apply { mkdirs() }
    val look = listOf(spec.paper, spec.color, spec.width, spec.height, spec.file, spec.filePage).hashCode()
    val stamp = PageStore.file(spec.id).lastModified()
    val name = "${PageStore.safe(spec.id)}_$width"
    val target = File(dir, "${name}_${stamp}_$look.webp")
    if (!target.exists()) {
      val bitmap = PageRenderer().snapshot(spec, width)
      val temp = File.createTempFile("thumb", null, dir)
      @Suppress("DEPRECATION")
      temp.outputStream().use { bitmap.compress(Bitmap.CompressFormat.WEBP, 88, it) }
      temp.renameTo(target)
      dir.listFiles { f -> f.name.startsWith("${name}_") && f != target }?.forEach(File::delete)
    }
    return Uri.fromFile(target).toString()
  }

  private fun displayName(uri: Uri): String {
    val name = if (uri.scheme == "content") {
      context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
    } else uri.lastPathSegment
    return (name ?: "Imported").substringBeforeLast('.').ifBlank { "Imported" }
  }

  private fun open(uri: Uri) = context.contentResolver.openInputStream(uri) ?: throw RihaError("Could not open this file")

  private fun importPdf(uri: Uri): Map<String, Any?> {
    val name = "${UUID.randomUUID()}.pdf"
    val target = PageStore.asset(name)
    try {
      open(uri).use { input -> target.outputStream().use(input::copyTo) }
      val sizes = Pdfs.use(name) { pdf ->
        (0 until pdf.pageCount).map { i -> pdf.openPage(i).use { mapOf("width" to it.width, "height" to it.height) } }
      }
      return mapOf("file" to name, "title" to displayName(uri), "pages" to sizes, "outline" to runCatching { outline(target) }.getOrDefault(emptyList()))
    } catch (e: SecurityException) {
      target.delete()
      throw RihaError("This PDF is password protected")
    } catch (e: Exception) {
      target.delete()
      throw RihaError("This file could not be opened as a PDF")
    }
  }

  /** Top two levels of the PDF's own table of contents. */
  private fun outline(file: File): List<Map<String, Any>> = PDDocument.load(file).use { doc ->
    val out = ArrayList<Map<String, Any>>()
    fun add(item: com.tom_roush.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineItem, depth: Int) {
      val page = item.findDestinationPage(doc)?.let(doc.pages::indexOf) ?: -1
      if (page >= 0 && !item.title.isNullOrBlank()) out.add(mapOf("title" to item.title, "page" to page))
      if (depth < 1) item.children().forEach { add(it, depth + 1) }
    }
    doc.documentCatalog.documentOutline?.children()?.forEach { add(it, 0) }
    out
  }

  /** Copies a picture in, upright and no larger than needed. */
  private fun importPicture(uri: Uri): Map<String, Any?> {
    val bytes = open(uri).use { it.readBytes() }
    val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
    if (size.outWidth <= 0) throw RihaError("This picture could not be opened")
    var sample = 1
    while (max(size.outWidth, size.outHeight) / (sample * 2) >= 2400) sample *= 2
    val raw = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
      ?: throw RihaError("This picture could not be opened")
    val turn = android.media.ExifInterface(bytes.inputStream()).run {
      when (getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION, 1)) { 3 -> 180f; 6 -> 90f; 8 -> 270f; else -> 0f }
    }
    val fit = min(1f, 2400f / max(raw.width, raw.height))
    val bitmap = Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, Matrix().apply { postScale(fit, fit); postRotate(turn) }, true)
    val png = bitmap.hasAlpha()
    val name = "${UUID.randomUUID()}.${if (png) "png" else "jpg"}"
    PageStore.asset(name).outputStream().use { bitmap.compress(if (png) Bitmap.CompressFormat.PNG else Bitmap.CompressFormat.JPEG, 90, it) }
    return mapOf("file" to name, "title" to displayName(uri), "width" to bitmap.width, "height" to bitmap.height)
  }

  private fun shareFile(title: String, extension: String): File {
    val dir = File(context.cacheDir, "share").apply { mkdirs() }
    val clean = title.replace(Regex("[^\\p{L}\\p{M}\\p{N} ._-]"), " ").trim().take(80).ifBlank { "Note" }
    return File(dir, "$clean.$extension")
  }

  private fun listElements(): List<Map<String, Any>> {
    val dir = File(PageStore.cacheDir, "elements").apply { mkdirs() }
    fun preview(id: String, items: () -> List<Item>): String {
      val target = File(dir, "$id.png")
      if (!target.exists()) {
        val list = items(); val b = list.unionBounds().apply { inset(-4f, -4f) }
        val s = 240f / max(b.width(), b.height())
        val bitmap = Bitmap.createBitmap((b.width() * s).toInt().coerceAtLeast(1), (b.height() * s).toInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
        val c = Canvas(bitmap)
        c.scale(s, s); c.translate(-b.left, -b.top)
        PageRenderer().drawItems(c, list)
        Exporter.png(bitmap, target)
      }
      return Uri.fromFile(target).toString()
    }
    val mine = PageStore.elementsDir.listFiles { f -> f.extension == "ink" }.orEmpty().sortedByDescending { it.name }.mapNotNull { f ->
      runCatching { mapOf("id" to f.nameWithoutExtension, "preview" to preview(f.nameWithoutExtension) { PageStore.read(f) }, "mine" to true) }.getOrNull()
    }
    return mine + BuiltInElements.all.map { (id, items) -> mapOf("id" to id, "preview" to preview(id) { items }, "mine" to false) }
  }

  /** Copies an exported file to the device's Downloads folder, which needs no permission. */
  private fun saveToDownloads(uri: Uri, mimeType: String) {
    val source = File(uri.path ?: throw RihaError("That file is gone"))
    val resolver = context.contentResolver
    val values = ContentValues().apply {
      put(MediaStore.Downloads.DISPLAY_NAME, source.name)
      put(MediaStore.Downloads.MIME_TYPE, mimeType)
    }
    val target = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: throw RihaError("Downloads is not available")
    val out = resolver.openOutputStream(target) ?: throw RihaError("Downloads is not available")
    out.use { source.inputStream().use { input -> input.copyTo(it) } }
  }

  private fun createBackup(library: String, title: String): String =
    shareFile(title, "rihabackup").also { Backup.write(it, library) }.let { Uri.fromFile(it).toString() }

  private fun restoreBackup(uri: Uri) = Backup.read(open(uri), File(context.cacheDir, "restore")) ?: throw RihaError("This is not a Riha Notes backup")

  private fun currentActivity() = appContext.currentActivity ?: throw Exceptions.MissingActivity()

  /** Android closes the app when this works. Otherwise it returns once Android's own screen took over. */
  private suspend fun installUpdate() {
    val app = context.applicationContext
    val outcome = try {
      val release = Updates.newer(app) ?: throw RihaError("This is already the newest version")
      Updates.install(app, Updates.download(app, release) { sendEvent("onUpdateProgress", mapOf("done" to it)) })
    } catch (e: java.io.IOException) {
      throw RihaError("Could not download the update. Check your internet connection.")
    }
    when (outcome) {
      is Updates.Outcome.Ask -> currentActivity().startActivity(outcome.screen)
      is Updates.Outcome.Failed -> throw RihaError(outcome.message)
    }
  }

  private var login: CompletableDeferred<Intent?>? = null

  /** Shows Google's own login if needed. False when it was closed. */
  private suspend fun connectDrive(): Boolean {
    val activity = currentActivity()
    val client = Identity.getAuthorizationClient(activity)
    var result = client.authorize(DriveBackup.request(activity)).await()
    val consent = result.pendingIntent
    if (result.hasResolution() && consent != null) {
      val answer = CompletableDeferred<Intent?>().also { login = it }
      activity.startIntentSenderForResult(consent.intentSender, LOGIN_CODE, null, 0, 0, 0)
      result = client.getAuthorizationResultFromIntent(answer.await() ?: return false)
    }
    DriveBackup.connected(activity.applicationContext, result.accessToken ?: return false)
    return true
  }

  /** Errors from the network are technical; people need to know what to do about them. */
  private suspend fun <T> online(task: suspend () -> T): T = try { task() } catch (e: DriveProblem) {
    throw RihaError(e.message!!)
  } catch (e: java.io.IOException) {
    throw RihaError("Could not reach Google Drive. Check your internet connection.")
  } catch (e: ApiException) {
    throw RihaError(
      if (e.statusCode == CommonStatusCodes.NETWORK_ERROR) "Could not reach Google. Check your internet connection."
      else "Google could not log you in (${e.statusCode})",
    )
  }

  private companion object { const val LOGIN_CODE = 7301 }
}
