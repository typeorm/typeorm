export class VersionUtils {
    static isGreaterOrEqual(
        version: string | undefined,
        targetVersion: string,
    ): boolean {
        if (!version) {
            return false
        }

        const v1 = parseVersion(version)
        const v2 = parseVersion(targetVersion)

        if (!v1 || !v2) {
            return false
        }

        const length = Math.max(v1.length, v2.length)
        for (let i = 0; i < length; i++) {
            const a = v1[i] ?? 0
            const b = v2[i] ?? 0
            if (a > b) {
                return true
            } else if (a < b) {
                return false
            }
        }

        return true
    }
}

/**
 *
 * @param version
 */
function parseVersion(version: string): number[] | undefined {
    const segments = version.split(".").map((value) => value.trim())

    // A segment must start with a digit. Suffixes such as
    // "27-MariaDB" are fine (parseInt stops at the suffix), but a
    // segment with no leading digit ("x", "", "v12") makes the whole
    // version unparseable. Previously such segments became NaN, every
    // comparison against NaN was false, and isGreaterOrEqual fell
    // through to true -- enabling version-gated features for a
    // database whose version could not be read at all.
    if (segments.some((value) => !/^\d/.test(value))) {
        return undefined
    }

    return segments.map((value) => parseInt(value, 10))
}
