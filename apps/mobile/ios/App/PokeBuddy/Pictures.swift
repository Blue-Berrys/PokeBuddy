import ImageIO
import PhotosUI

/// Pictures the owner picks. The app keeps its own small copy, so it needs no permission for the photo library,
/// and what a camera adds, such as the place, is left behind (docs/adr/0018-pictures-are-files.md).
enum Pictures {
    /// For one message. Node has the same number.
    static let most = 4
    private static let longest = 4096.0
    /// Enough to read the screenshot of a phone.
    private static let pixels = 3_000_000.0

    /// Loads and saves one after the other, off the main thread. `unreadable` when one of them failed.
    static func save(_ picked: [NSItemProvider], in folder: URL) async -> (saved: [[String: String]], unreadable: Bool) {
        var saved: [[String: String]] = []
        var unreadable = false
        for item in picked {
            do {
                saved.append(try await save(item, in: folder))
            } catch {
                NSLog("A picture cannot be read")
                unreadable = true
            }
        }
        return (saved, unreadable)
    }

    private static func save(_ item: NSItemProvider, in folder: URL) async throws -> [String: String] {
        try await withCheckedThrowingContinuation { continuation in
            // The file is gone when this block returns.
            _ = item.loadFileRepresentation(forTypeIdentifier: UTType.image.identifier) { url, error in
                continuation.resume(with: Result {
                    guard let url else { throw error ?? Problem("The picture cannot be read") }
                    let id = UUID().uuidString.lowercased()
                    let file = folder.appendingPathComponent("\(id).jpg")
                    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                    try small(url).write(to: file, options: .atomic)
                    return ["id": id, "path": file.path]
                })
            }
        }
    }

    private static func small(_ url: URL) throws -> Data {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let about = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let width = about[kCGImagePropertyPixelWidth] as? Double, let height = about[kCGImagePropertyPixelHeight] as? Double,
              width > 0, height > 0
        else { throw Problem("This is not a picture") }
        let scale = min(1, longest / max(width, height), (pixels / (width * height)).squareRoot())
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            // Turned the way the camera was held.
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: max(1, Int(max(width, height) * scale)),
        ]
        guard let picture = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { throw Problem("This is not a picture") }
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let frame = CGRect(x: 0, y: 0, width: picture.width, height: picture.height)
        // A JPEG has no transparent parts; they would become black.
        return UIGraphicsImageRenderer(size: frame.size, format: format).jpegData(withCompressionQuality: 0.85) { context in
            UIColor.white.setFill()
            context.fill(frame)
            UIImage(cgImage: picture).draw(in: frame)
        }
    }
}
