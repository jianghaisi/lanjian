import { net } from 'electron'
import { decodeNoArgs } from '../../../../contracts/ipc'
import {
  decodeVoiceCommandArgs,
  decodeVoiceMicArmedArgs,
  decodeVoiceSettingsArgs,
  decodeVoiceSynthesizeArgs,
  decodeVoiceTranscribeArgs
} from '../../../../contracts/assistant/voice-contracts'
import { registerValidatedIpc, type IpcRegistrar } from '../../../platform/ipc/validated-ipc'
import { VoiceSpeechService } from '../application/voice-speech-service'
import type { LanjianToolBus } from '../../mcp/application/lanjian-tool-bus'
import type { BookModelsService } from '../../models/application/book-models-service'
import type { ModelConnectionsService } from '../../models/application/model-connections-service'
import type { AiClient } from '../../models/application/ai-client'

export function registerVoiceControl(
  ipc: IpcRegistrar,
  deps: {
    userDataDir: string
    toolBus: LanjianToolBus
    projectAi: BookModelsService
    globalConnections?: ModelConnectionsService
    ai: AiClient
  }
): VoiceSpeechService {
  const service = new VoiceSpeechService(
    deps.userDataDir,
    deps.toolBus,
    deps.projectAi,
    deps.ai,
    (url, init) => net.fetch(url.toString(), init),
    deps.globalConnections
  )

  registerValidatedIpc(ipc, 'voice:get-settings', decodeNoArgs, () => service.getSettings())
  registerValidatedIpc(ipc, 'voice:save-settings', decodeVoiceSettingsArgs, input => service.saveSettings(input))
  registerValidatedIpc(ipc, 'voice:set-mic-armed', decodeVoiceMicArmedArgs, armed => service.setMicArmed(armed))
  registerValidatedIpc(ipc, 'voice:transcribe', decodeVoiceTranscribeArgs, input => service.transcribe(input))
  registerValidatedIpc(ipc, 'voice:synthesize', decodeVoiceSynthesizeArgs, input => service.synthesize(input))
  registerValidatedIpc(ipc, 'voice:execute-command', decodeVoiceCommandArgs, input => service.executeCommand(input))

  return service
}
