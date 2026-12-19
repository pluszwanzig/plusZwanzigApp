import CryptoKit
import ExpoModulesCore
import PDFKit

// Untested (no iOS device). Rendering and barcode are still missing; the import then falls back to manual entry.
public class NativeToolsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("NativeTools")

    View(PdfPageView.self) {
      Prop("source") { (view: PdfPageView, uri: URL?) in view.load(uri) }
      Prop("page") { (_: PdfPageView, _: Int) in }
    }

    AsyncFunction("extractText") { (uri: URL) -> String in
      guard let doc = PDFDocument(url: uri) else {
        throw Exception(name: "ERR_PDF", description: "PDF not readable")
      }
      return (0..<doc.pageCount).compactMap { doc.page(at: $0)?.string }.joined(separator: "\n")
    }

    AsyncFunction("renderPage") { (_: URL, _: Int, _: Int) -> String in
      throw Exception(name: "ERR_UNSUPPORTED", description: "Not yet implemented on iOS")
    }

    AsyncFunction("readAztec") { (_: URL) -> String? in
      throw Exception(name: "ERR_UNSUPPORTED", description: "Not yet implemented on iOS")
    }

    AsyncFunction("createBackup") { (_: String, _: String, _: [[String: String]], _: URL) -> Double in
      throw Exception(name: "ERR_UNSUPPORTED", description: "Not yet implemented on iOS")
    }

    AsyncFunction("openBackup") { (_: String, _: URL, _: URL) in
      throw Exception(name: "ERR_UNSUPPORTED", description: "Not yet implemented on iOS")
    }

    AsyncFunction("sha256") { (uri: URL) -> String in
      let data = try Data(contentsOf: uri)
      return SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }
  }
}

/// Control mode on iOS: PDFKit shows the original PDF, zoomable (untested).
public class PdfPageView: ExpoView {
  private let pdfView = PDFView()

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    pdfView.autoScales = true
    pdfView.backgroundColor = .white
    addSubview(pdfView)
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    pdfView.frame = bounds
  }

  func load(_ uri: URL?) {
    pdfView.document = uri.flatMap { PDFDocument(url: $0) }
  }
}
