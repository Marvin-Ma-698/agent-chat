// 把一段录音转成文字：stt 音频文件 语言（zh-CN / ja-JP / en-US）。用系统自带的离线识别，音频不出本机。
import AVFoundation
import Foundation
import Speech

func fail(_ text: String) -> Never {
    FileHandle.standardError.write(Data(text.utf8))
    exit(1)
}

let names = ["zh-CN": "中文", "ja-JP": "日语", "en-US": "英语"]

@main struct STT {
    static func has(_ locales: [Locale], _ locale: Locale) -> Bool {
        locales.contains { $0.identifier(.bcp47) == locale.identifier(.bcp47) }
    }

    /// 装上（或登记）这个模块要用的模型。下载 45 秒没有任何进展就放弃，免得一直转圈。
    static func prepare(_ module: any SpeechModule, _ language: String) async throws {
        guard let request = try await AssetInventory.assetInstallationRequest(supporting: [module]) else { return }
        let watch = Task {
            try await Task.sleep(nanoseconds: 45_000_000_000)
            if request.progress.fractionCompleted == 0 {
                fail("这台电脑还没有\(language)语音模型，自动下载没有动静。请到“系统设置 → 键盘 → 听写 → 语言”里添加\(language)，等它下载完再试。")
            }
        }
        defer { watch.cancel() }
        try await request.downloadAndInstall()
    }

    static func main() async {
        let args = CommandLine.arguments
        guard args.count == 3, let language = names[args[2]] else { fail("用法：stt 音频文件 zh-CN|ja-JP|en-US") }
        do {
            let wanted = Locale(identifier: args[2])
            let file = try AVAudioFile(forReading: URL(fileURLWithPath: args[1]))
            let newer = await SpeechTranscriber.installedLocales, dictation = await DictationTranscriber.installedLocales
            if !has(newer, wanted), has(dictation, wanted) {
                let module = DictationTranscriber(locale: wanted, preset: .longDictation)
                try await prepare(module, language)
                let analyzer = SpeechAnalyzer(modules: [module])
                async let text = module.results.reduce(into: "") { all, part in all += String(part.text.characters) }
                try await finish(analyzer, file)
                print(try await text)
            } else {
                let module = SpeechTranscriber(locale: wanted, preset: .transcription)
                try await prepare(module, language)
                let analyzer = SpeechAnalyzer(modules: [module])
                async let text = module.results.reduce(into: "") { all, part in all += String(part.text.characters) }
                try await finish(analyzer, file)
                print(try await text)
            }
        } catch {
            fail(error.localizedDescription)
        }
    }

    static func finish(_ analyzer: SpeechAnalyzer, _ file: AVAudioFile) async throws {
        if let last = try await analyzer.analyzeSequence(from: file) {
            try await analyzer.finalizeAndFinish(through: last)
        } else {
            await analyzer.cancelAndFinishNow()
        }
    }
}
