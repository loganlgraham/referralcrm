// Optional, local-only helper for the disposable routing lab. No image files are written.
import Foundation
import Vision

struct Line: Encodable {
    let text: String
    let x: Double
    let y: Double
}
let data = FileHandle.standardInput.readDataToEndOfFile()
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false
request.recognitionLanguages = ["en-US"]
try VNImageRequestHandler(data: data, options: [:]).perform([request])
let lines = (request.results ?? []).compactMap { observation -> Line? in
    guard let result = observation.topCandidates(1).first else { return nil }
    return Line(text: result.string, x: observation.boundingBox.minX, y: 1 - observation.boundingBox.midY)
}
FileHandle.standardOutput.write(try JSONEncoder().encode(lines))
