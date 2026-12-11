import { isIP } from 'node:net'

interface HeaderSource {
  header: (name: string) => string | undefined
}

export interface ClientIpProps {
  request: HeaderSource
  headerName: string
}

/**
 * Adres IP klienta z jednego zaufanego nagłówka proxy (CLIENT_IP_HEADER).
 * Przy liście adresów (X-Forwarded-For) bierzemy pierwszy. Wartość, która nie jest adresem IP,
 * jest odrzucana, żeby nie trafiała do kluczy limitów ani do listy sesji.
 */
export function clientIp(props: ClientIpProps) {
  const { request, headerName } = props

  const raw = request.header(headerName)?.split(',')[0]?.trim()

  const isValidIp = raw && isIP(raw)

  const validIp = isValidIp ? raw : null

  return validIp
}
