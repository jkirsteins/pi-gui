import Foundation
import PiRemoteTypes

guard CommandLine.arguments.count > 1 else {
    print("usage: ViewCost <view.bin>")
    exit(2)
}
let bytes = [UInt8](try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])))
guard (try? ViewModel.bincodeDeserialize(input: bytes)) != nil else {
    print("the view does not decode")
    exit(1)
}
let runs = 200
let started = DispatchTime.now().uptimeNanoseconds
for _ in 0..<runs {
    _ = try ViewModel.bincodeDeserialize(input: bytes)
}
let elapsed = Double(DispatchTime.now().uptimeNanoseconds - started) / 1_000_000
print(String(format: "swift decode: %.4f ms", elapsed / Double(runs)))
