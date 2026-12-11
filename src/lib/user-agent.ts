export interface DeviceDescription {
  browser: string
  operatingSystem: string
}

export interface DescribeDeviceProps {
  userAgent: string | null
}

/** Przeglądarka i system z nagłówka User-Agent, do listy zalogowanych urządzeń. */
export function describeDevice(
  props: DescribeDeviceProps,
): DeviceDescription | null {
  const { userAgent } = props

  if (!userAgent) {
    return null
  }

  const isEdge = /Edg\//.test(userAgent)
  const isOpera = /OPR\/|Opera/.test(userAgent)
  const isFirefox = /Firefox\//.test(userAgent)
  const isChrome = /Chrome\/|CriOS\//.test(userAgent)
  const isSafari = /Safari\//.test(userAgent)

  const browser = isEdge
    ? 'Edge'
    : isOpera
      ? 'Opera'
      : isFirefox
        ? 'Firefox'
        : isChrome
          ? 'Chrome'
          : isSafari
            ? 'Safari'
            : null
  const isIos = /iPhone|iPad|iPod/.test(userAgent)
  const isAndroid = /Android/.test(userAgent)
  const isWindows = /Windows/.test(userAgent)
  const isMac = /Mac OS X|Macintosh/.test(userAgent)
  const isLinux = /Linux/.test(userAgent)

  const operatingSystem = isIos
    ? 'iOS'
    : isAndroid
      ? 'Android'
      : isWindows
        ? 'Windows'
        : isMac
          ? 'macOS'
          : isLinux
            ? 'Linux'
            : null
  const isUnknown = !browser && !operatingSystem
  if (isUnknown) {
    return null
  }

  const browserValue = browser ?? '?'
  const operatingSystemValue = operatingSystem ?? '?'

  return { browser: browserValue, operatingSystem: operatingSystemValue }
}
