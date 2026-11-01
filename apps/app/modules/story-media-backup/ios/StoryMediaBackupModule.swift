import ExpoModulesCore
import Foundation

public class StoryMediaBackupModule: Module {
  public func definition() -> ModuleDefinition {
    Name("StoryMediaBackup")
    Function("apply") { () throws -> [[String: Any]] in
      return try self.excludedFiles().map { file in
        var url = file
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try url.setResourceValues(values)
        return try self.readback(url)
      }
    }
    Function("status") { () throws -> [[String: Any]] in
      return try self.excludedFiles().map { try self.readback($0) }
    }
    Function("applySource") { (uri: String) throws -> [String: Any] in
      guard let source = URL(string: uri), source.isFileURL else { throw NSError(domain: "StoryMediaBackup", code: 2) }
      let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      let camera = cache.appendingPathComponent("Camera", isDirectory: true).standardizedFileURL
      let candidate = source.standardizedFileURL
      guard candidate.path.hasPrefix(camera.path + "/"),
            candidate.lastPathComponent.range(of: "^[a-zA-Z0-9._-]+\\.(mp4|mov)$", options: .regularExpression) != nil else {
        throw NSError(domain: "StoryMediaBackup", code: 3)
      }
      let values = try candidate.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
      guard values.isRegularFile == true, values.isSymbolicLink != true,
            candidate.resolvingSymlinksInPath().standardizedFileURL == candidate else {
        throw NSError(domain: "StoryMediaBackup", code: 4)
      }
      var url = candidate
      var resourceValues = URLResourceValues()
      resourceValues.isExcludedFromBackup = true
      try url.setResourceValues(resourceValues)
      return try self.readback(url)
    }
  }

  // Exclude media and removal-authority files, never Documents, the directory,
  // manifests, or unrelated data. JS applies these exclusions after marker writes.
  private func excludedFiles() throws -> [URL] {
    return try mediaFiles() + removalMarkerFiles()
  }

  private func mediaFiles() throws -> [URL] {
    let documents = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask,
                                               appropriateFor: nil, create: false)
    let root = documents.appendingPathComponent("stories", isDirectory: true)
    guard FileManager.default.fileExists(atPath: root.path) else { return [] }
    // Never follow a symlinked directory outside the dedicated Story store.
    guard root.resolvingSymlinksInPath().standardizedFileURL == documents.resolvingSymlinksInPath().appendingPathComponent("stories", isDirectory: true).standardizedFileURL else {
      throw NSError(domain: "StoryMediaBackup", code: 1)
    }
    return try FileManager.default.contentsOfDirectory(at: root,
      includingPropertiesForKeys: [.isRegularFileKey, .isSymbolicLinkKey], options: []).filter { url in
        let name = url.lastPathComponent
        guard name.range(of: "^[a-z0-9-]+\\.mp4(\\.tmp)?$", options: .regularExpression) != nil else { return false }
        let values = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
        return values.isRegularFile == true && values.isSymbolicLink != true
      }
  }

  private func removalMarkerFiles() throws -> [URL] {
    let documents = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask,
                                               appropriateFor: nil, create: false)
    let root = documents.appendingPathComponent("stories", isDirectory: true)
    guard FileManager.default.fileExists(atPath: root.path) else { return [] }
    guard root.resolvingSymlinksInPath().standardizedFileURL == documents.resolvingSymlinksInPath().appendingPathComponent("stories", isDirectory: true).standardizedFileURL else {
      throw NSError(domain: "StoryMediaBackup", code: 1)
    }
    return try FileManager.default.contentsOfDirectory(at: root,
      includingPropertiesForKeys: [.isRegularFileKey, .isSymbolicLinkKey], options: []).filter { url in
        guard url.lastPathComponent.hasPrefix("story-removals.json") else { return false }
        let values = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
        return values.isRegularFile == true && values.isSymbolicLink != true &&
          url.resolvingSymlinksInPath().standardizedFileURL == url.standardizedFileURL
      }
  }

  private func readback(_ url: URL) throws -> [String: Any] {
    let values = try url.resourceValues(forKeys: [.isExcludedFromBackupKey])
    return ["file": url.lastPathComponent, "excluded": values.isExcludedFromBackup == true]
  }
}
