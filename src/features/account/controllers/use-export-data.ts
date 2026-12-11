import { useMessages } from '#/i18n/context'
import { panelMessages } from '#/i18n/messages/panel'
import { downloadFile } from '#/lib/download'
import { useDataMutation } from '#/shared/data/mutations'
import { accountApi } from '../data/client/api'

export interface ExportFileNameProps {
  now?: Date
}

/** Nazwa pliku eksportu z dzisiejszą datą (timeblame-export-2026-11-27.json). */
export const exportFileName = (props: ExportFileNameProps = {}) => {
  const { now = new Date() } = props

  return `timeblame-export-${now.toISOString().slice(0, 10)}.json`
}

/** Pobranie wszystkich danych konta jako plik JSON (RODO: prawo do przenoszenia danych). */
export function useExportData() {
  const messages = useMessages({ dictionary: panelMessages }).export
  const download = useDataMutation({
    callback: () => accountApi.exportData(),
    options: {
      invalidate: [],
      success: messages.done,
      onSuccess: (payload) =>
        downloadFile({
          name: exportFileName(),
          parts: [JSON.stringify(payload, null, 2)],
          type: 'application/json',
        }),
    },
  })

  const start = () => download.mutate(undefined)

  return {
    busy: download.isPending,
    start,
  }
}
