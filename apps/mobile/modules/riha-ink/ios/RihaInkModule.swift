import ExpoModulesCore
import UIKit

/// For features that only Android has so far. JS keeps people from getting here; see `src/lib/ipad.ts`.
private final class NotPortedException: Exception, @unchecked Sendable {
  override var reason: String { "This is coming to iPad" }
}

private func notPorted() throws { throw NotPortedException() }

public final class RihaInkModule: Module {
  /// Width and middle, see `WindowControls.Place`.
  private var windowControls: [CGFloat] = [0, 0]

  public func definition() -> ModuleDefinition {
    Name("RihaInk")
    Events("onUpdateProgress", "onWindowControlsChange")

    OnCreate {
      guard let config = appContext?.config, let files = config.documentDirectory, let cache = config.cacheDirectory else { return }
      PageStore.shared.start(files: files, cache: cache)
      guard #available(iOS 26.0, *) else { return }
      DispatchQueue.main.async { [weak self] in
        WindowControls.watch { place in
          self?.windowControls = [place.width, place.middle]
          self?.sendEvent("onWindowControlsChange")
        }
      }
    }
    Function("windowControls") { self.windowControls }
    OnAppEntersBackground { PageStore.shared.flush() }

    // Page files

    AsyncFunction("flushPages") { PageStore.shared.flush() }
    AsyncFunction("copyPages") { (pairs: [[String]]) in
      for pair in pairs where pair.count == 2 { try PageStore.shared.copy(from: pair[0], to: pair[1]) }
    }
    AsyncFunction("closeDocument") { (id: String, pageIds: [String]) in
      History.close(id)
      PageStore.shared.forget(pageIds)
    }.runOnQueue(.main)
    AsyncFunction("deletePages") { (ids: [String]) in try ids.forEach(PageStore.shared.delete) }
    AsyncFunction("deleteAssets") { (names: [String]) in
      Pdfs.close()
      for name in names { try? FileManager.default.removeItem(at: PageStore.shared.asset(name)) }
    }
    AsyncFunction("thumbnail") { (page: PageRecord, width: Int) in 
      try readable { try Thumbnails.url(page.spec, width: width).absoluteString }
    }

    // Imports

    AsyncFunction("importPdf") { (uri: URL) in
      try readable {
        let pdf = try Pdfs.add(uri)
        return [
          "file": pdf.name, "title": title(of: uri), "pages": pdf.sizes.map { ["width": $0.width, "height": $0.height] },
          "outline": pdf.outline.map { ["title": $0.title, "page": $0.page] as [String: Any] },
        ] as [String: Any]
      }
    }
    AsyncFunction("importPicture") { (uri: URL) in
      try readable {
        let picture = try Pictures.add(uri)
        return ["file": picture.name, "title": title(of: uri), "width": picture.width, "height": picture.height] as [String: Any]
      }
    }

    // Exports

    AsyncFunction("exportPdf") { (pages: [PageRecord], title: String) in
      try readable {
        let target = try shareFile(title, "pdf")
        try Exporter.pdf(pages.map(\.spec), to: target)
        return target.absoluteString
      }
    }
    AsyncFunction("exportPicture") { (page: PageRecord, title: String) in
      try readable {
        let target = try shareFile(title, "png")
        try Pictures.write(Exporter.page(page.spec, width: 2000), to: target, as: .png)
        return target.absoluteString
      }
    }
    // The iPad has no shared Downloads folder, so this asks for a place in Files.
    AsyncFunction("saveToDownloads") { (uri: URL, _: String, promise: Promise) in
      guard let screen = self.appContext?.utilities?.currentViewController() else { return promise.reject(RihaException("Files could not be opened")) }
      FileSaver.show(uri, over: screen) { promise.resolve() }
    }.runOnQueue(.main)

    // Reading. Typed text, PDFs and pictures are not read yet, so search finds only titles.

    AsyncFunction("isLanguageReady") { (_: String) in false }
    AsyncFunction("readPrinted") { (_: PageRecord) in [[String: String]]() }

    // Elements

    AsyncFunction("listElements") { try readable { try Elements.list() } }
    AsyncFunction("deleteElement") { (id: String) in try readable { try Elements.delete(id) } }

    // Backup

    AsyncFunction("createBackup") { (library: String, title: String) in
      try readable {
        let target = try shareFile(title, "rihabackup")
        try Backup.write(to: target, library: library)
        return target.absoluteString
      }
    }
    AsyncFunction("restoreBackup") { (uri: URL) in
      try readable {
        let temp = FileManager.default.temporaryDirectory.appendingPathComponent("restore", isDirectory: true)
        guard let library = try Backup.read(uri, temp: temp) else { throw AssetError(message: "This is not a Riha Notes backup") }
        return library
      }
    }

    // Not ported yet

    AsyncFunction("downloadLanguage") { (_: String) in try notPorted() }
    AsyncFunction("readHandwriting") { (_: String, _: String) in try notPorted() }
    AsyncFunction("driveStatus") { try notPorted() }
    AsyncFunction("connectDrive") { try notPorted() }
    AsyncFunction("disconnectDrive") { try notPorted() }
    AsyncFunction("planDriveBackup") { (_: String) in try notPorted() }
    AsyncFunction("backUpToDrive") { try notPorted() }
    AsyncFunction("driveBackups") { try notPorted() }
    AsyncFunction("restoreFromDrive") { (_: String) in try notPorted() }

    // Apple only allows app builds from the App Store and TestFlight, so these stay Android only.

    AsyncFunction("newerVersion") { try notPorted() }
    AsyncFunction("planUpdates") { (_: String) in try notPorted() }
    AsyncFunction("allowUpdates") { try notPorted() }
    AsyncFunction("installUpdate") { try notPorted() }

    View(InkEditorView.self) {
      Events(
        "onHistoryChange", "onPageChange", "onRest", "onPageSaved", "onSelectionChange", "onEmptyTap", "onPullPastEnd", "onToolFinished",
        "onTap", "onTextEditing", "onStylus", "onEraserToggle"
      )
      Prop("documentId") { (view: InkEditorView, id: String) in view.nextProps.documentId = id }
      Prop("initialPage") { (view: InkEditorView, index: Int) in view.nextProps.initialPage = index }
      Prop("initialPosition") { (view: InkEditorView, position: Position?) in view.nextProps.initialPosition = position }
      Prop("vertical") { (view: InkEditorView, vertical: Bool) in view.nextProps.vertical = vertical }
      Prop("pages") { (view: InkEditorView, pages: [PageRecord]) in view.nextProps.pages = pages.map(\.spec) }
      Prop("tool") { (view: InkEditorView, tool: ToolSpec) in view.nextProps.tool = tool }
      Prop("barTop") { (view: InkEditorView, height: Double) in view.nextProps.barTop = height }
      Prop("barBottom") { (view: InkEditorView, height: Double) in view.nextProps.barBottom = height }
      Prop("centered") { (view: InkEditorView, centered: Bool) in view.nextProps.centered = centered }
      Prop("zoomWindow") { (view: InkEditorView, open: Bool) in view.nextProps.zoomWindow = open }
      OnViewDidUpdateProps { (view: InkEditorView) in view.applyProps() }
      Prop("fingerDraws") { (view: InkEditorView, on: Bool) in view.fingerDraws = on }
      Prop("accent") { (view: InkEditorView, color: Int) in view.accent = .argb(Int32(truncatingIfNeeded: color)) }

      AsyncFunction("undo") { (view: InkEditorView) in view.undo() }
      AsyncFunction("redo") { (view: InkEditorView) in view.redo() }
      AsyncFunction("goToPage") { (view: InkEditorView, index: Int, animated: Bool) in view.goToPage(index, animated: animated) }
      AsyncFunction("clearPage") { (view: InkEditorView, inkOnly: Bool) in view.clearPage(inkOnly: inkOnly) }
      AsyncFunction("selectionAction") { (view: InkEditorView, name: String, color: Int?) in view.selectionAction(name, color: color) }
      AsyncFunction("colorAt") { (view: InkEditorView, x: Double, y: Double) in view.colorAt(CGPoint(x: x, y: y)) }
      AsyncFunction("paste") { (view: InkEditorView, x: Double?, y: Double?) in
        view.paste(at: x.flatMap { x in y.map { CGPoint(x: x, y: $0) } })
      }
      AsyncFunction("zoomWindowStep") { (view: InkEditorView, direction: String) in view.zoomWindowStep(direction) }
      AsyncFunction("insertPicture") { (view: InkEditorView, file: String, width: Double, height: Double) in
        view.insertPicture(file, width: width, height: height)
      }
      AsyncFunction("insertElement") { (view: InkEditorView, id: String) in
        try readable { view.insert(try Elements.items(id), resizing: true) }
      }
      AsyncFunction("insertText") { (view: InkEditorView, text: String) in view.insertText(text) }
      AsyncFunction("saveSelectionAsElement") { (view: InkEditorView) in try readable { try Elements.save(view.selectedItems) } }
      AsyncFunction("shareSelection") { (view: InkEditorView) in
        try readable { () -> String? in
          guard let image = try view.selectionSnapshot() else { return nil }
          let target = try shareFile("Selection", "png")
          try Pictures.write(image, to: target, as: .png)
          return target.absoluteString
        }
      }

      // Not ported yet

      AsyncFunction("readSelection") { (_: InkEditorView, _: String) in try notPorted() }
    }

    // After the canvas, as JS gets the first view when it does not ask for one by name.
    View(IconView.self) {
      ViewName("Icon")
      Prop("shapes") { (view: IconView, shapes: String) in view.shapes = shapes }
      Prop("color") { (view: IconView, color: Int) in view.color = UIColor(cgColor: .argb(Int32(truncatingIfNeeded: color))) }
    }
    View(BackdropBlurView.self) {
      ViewName("BackdropBlur")
      Prop("fade") { (view: BackdropBlurView, fade: Double) in view.fade = fade }
      Prop("upwards") { (view: BackdropBlurView, upwards: Bool) in view.upwards = upwards }
      Prop("strength") { (view: BackdropBlurView, strength: Double?) in view.strength = strength ?? 7.7 }
    }
  }
}

private final class RihaException: GenericException<String>, @unchecked Sendable {
  override var reason: String { param }
}

/// Passes on the messages that were written for people.
private func readable<T>(_ work: () throws -> T) throws -> T {
  do { return try work() } catch let error as AssetError { throw RihaException(error.message) } catch let error as PageFileError {
    throw RihaException(error.message)
  }
}

private func title(of file: URL) -> String {
  let name = file.deletingPathExtension().lastPathComponent.trimmingCharacters(in: .whitespaces)
  return name.isEmpty ? "Imported" : name
}

/// A file named after `title`, which is what the person who gets it sees.
private func shareFile(_ title: String, _ type: String) throws -> URL {
  let clean = title.replacingOccurrences(of: "[^\\p{L}\\p{M}\\p{N} ._-]", with: " ", options: .regularExpression)
    .trimmingCharacters(in: .whitespaces).prefix(80)
  let folder = FileManager.default.temporaryDirectory.appendingPathComponent("share", isDirectory: true)
  try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
  return folder.appendingPathComponent("\(clean.isEmpty ? "Note" : clean).\(type)")
}

/// Small pictures of pages for the library, kept until the page changes.
private enum Thumbnails {
  static func url(_ spec: PageSpec, width: Int) throws -> URL {
    let store = PageStore.shared, files = FileManager.default
    let saved = try? files.attributesOfItem(atPath: store.file(spec.id).path)[.modificationDate] as? Date
    let stamp = Int(((saved ?? nil)?.timeIntervalSince1970 ?? 0) * 1000)
    let name = "\(try store.safe(spec.id))_\(width)_"
    let look = "\(spec.paper)_\(spec.color)_\(Int(spec.width))x\(Int(spec.height))_\(spec.file ?? "")_\(spec.filePage)"
    let target = store.thumbsDir.appendingPathComponent("\(name)\(stamp)_\(look).png")
    if files.fileExists(atPath: target.path) { return target }
    let old = (try? files.contentsOfDirectory(at: store.thumbsDir, includingPropertiesForKeys: nil)) ?? []
    try Pictures.write(Exporter.page(spec, width: width), to: target, as: .png)
    for file in old where file.lastPathComponent.hasPrefix(name) && file != target { try? files.removeItem(at: file) }
    return target
  }
}

/// Stickers: the ones people saved, newest first, then the starter set.
private enum Elements {
  static func list() throws -> [[String: Any]] {
    let files = (try? FileManager.default.contentsOfDirectory(at: PageStore.shared.elementsDir, includingPropertiesForKeys: nil)) ?? []
    let ids = files.filter { $0.pathExtension == "ink" }.map { $0.deletingPathExtension().lastPathComponent }.sorted(by: >)
    let mine = ids.compactMap { id in (try? preview(id)).map { ["id": id, "preview": $0, "mine": true] as [String: Any] } }
    return try mine + BuiltInElements.all.map { ["id": $0.id, "preview": try preview($0.id), "mine": false] }
  }

  static func items(_ id: String) throws -> [Item] {
    let file = try PageStore.shared.element(id)
    if FileManager.default.fileExists(atPath: file.path) { return try PageFile.decode(Data(contentsOf: file)) }
    return BuiltInElements.all.first { $0.id == id }?.strokes ?? []
  }

  static func save(_ items: [Item]) throws {
    if items.isEmpty { return }
    try PageFile.encode(items).write(to: PageStore.shared.element("\(Int(Date().timeIntervalSince1970 * 1000))"), options: .atomic)
  }

  static func delete(_ id: String) throws {
    for file in [try PageStore.shared.element(id), try picture(id)] { try? FileManager.default.removeItem(at: file) }
  }

  private static func picture(_ id: String) throws -> URL {
    PageStore.shared.elementPreviewsDir.appendingPathComponent("\(try PageStore.shared.safe(id)).png")
  }

  /// Drawn once.
  private static func preview(_ id: String) throws -> String {
    let target = try picture(id)
    if !FileManager.default.fileExists(atPath: target.path) {
      let items = try items(id), box = items.unionBounds().insetBy(dx: -4, dy: -4)
      try Pictures.write(Exporter.picture(items, on: nil, region: box, scale: 240 / max(box.width, box.height)), to: target, as: .png)
    }
    return target.absoluteString
  }
}

/// Asks where in Files to put a copy.
private final class FileSaver: NSObject, UIDocumentPickerDelegate {
  /// The picker does not keep its delegate, so this does while it is open.
  private static var current: FileSaver?
  private let done: () -> Void

  private init(_ done: @escaping () -> Void) { self.done = done }

  static func show(_ file: URL, over screen: UIViewController, done: @escaping () -> Void) {
    let saver = FileSaver(done), picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
    current = saver
    picker.delegate = saver
    screen.present(picker, animated: true)
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { finish() }
  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finish() }

  private func finish() {
    FileSaver.current = nil
    done()
  }
}
