import ExpoModulesCore
import LiteRTLM

// The small AI on iPhone: the same LiteRT-LM engine and the same .litertlm model file as Android.
// The engine is kept loaded between requests, and released by unload().
actor SamalaAiEngineHolder {
  private var engine: Engine?
  private var loadedPath: String?

  func engine(for path: String) async throws -> Engine {
    if let engine, loadedPath == path { return engine }
    engine = nil
    loadedPath = nil
    let config = try EngineConfig(modelPath: path, backend: .cpu(), cacheDir: NSTemporaryDirectory())
    let e = Engine(engineConfig: config)
    try await e.initialize() // can take several seconds the first time
    engine = e
    loadedPath = path
    return e
  }

  func unload() {
    engine = nil
    loadedPath = nil
  }
}

public class SamalaAiModule: Module {
  private let holder = SamalaAiEngineHolder()

  public func definition() -> ModuleDefinition {
    Name("SamalaAi")

    Function("deviceInfo") { () -> [String: Any] in
      let ram = Double(ProcessInfo.processInfo.physicalMemory) / 1_073_741_824.0
      // Same rule as Android: about 6 GB of memory (reported a little under).
      return ["ramGb": ram, "abi64": true, "sdk": 0, "supported": ram >= 5.3]
    }

    AsyncFunction("generate") { (modelPath: String, prompt: String) async throws -> String in
      let engine = try await self.holder.engine(for: modelPath)
      let conversation = try await engine.createConversation()
      let reply = try await conversation.sendMessage(Message(prompt))
      return reply.toString
    }

    AsyncFunction("unload") { () async in
      await self.holder.unload()
    }
  }
}
