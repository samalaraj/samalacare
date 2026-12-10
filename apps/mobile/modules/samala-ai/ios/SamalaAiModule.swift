import ExpoModulesCore

// On iPhone, phase 1 uses SamalaCare's built-in reader for talk (works offline).
// The small AI on iPhone (LiteRT-LM Swift package) is planned for a later phase.
public class SamalaAiModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SamalaAi")

    Function("deviceInfo") { () -> [String: Any] in
      let ram = Double(ProcessInfo.processInfo.physicalMemory) / 1_073_741_824.0
      return ["ramGb": ram, "abi64": true, "sdk": 0, "supported": false]
    }

    AsyncFunction("generate") { (_: String, _: String) -> String in
      throw Exception(name: "ERR_AI", description: "The small AI is not available on iPhone yet")
    }

    AsyncFunction("unload") { () in }
  }
}
