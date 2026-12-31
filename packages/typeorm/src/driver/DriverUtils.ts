import type { Driver } from "./Driver"
import { hash, shorten } from "../util/StringUtils"
import { VersionUtils } from "../util/VersionUtils"

/**
 * Common driver utility functions.
 */
export class DriverUtils {
    // -------------------------------------------------------------------------
    // Public Static Methods
    // -------------------------------------------------------------------------

    /**
     * Returns true if given driver is SQLite-based driver.
     *
     * @param driver
     */
    static isSQLiteFamily(driver: Driver): boolean {
        return [
            "better-sqlite3",
            "capacitor",
            "cordova",
            "expo",
            "nativescript",
            "react-native",
            "sqljs",
        ].includes(driver.options.type)
    }

    /**
     * Returns true if given driver is MySQL-based driver.
     *
     * @param driver
     */
    static isMySQLFamily(driver: Driver): boolean {
        return ["mysql", "mariadb"].includes(driver.options.type)
    }

    static isReleaseVersionOrGreater(driver: Driver, version: string): boolean {
        return VersionUtils.isGreaterOrEqual(driver.version, version)
    }

    static isPostgresFamily(driver: Driver): boolean {
        return ["postgres", "aurora-postgres", "cockroachdb"].includes(
            driver.options.type,
        )
    }

    /**
     * Normalizes and builds a new driver options.
     * Extracts settings from connection url and sets to a new options object.
     *
     * @param options
     * @param buildOptions
     * @param buildOptions.useSid
     */
    static buildDriverOptions(
        options: any,
        buildOptions?: { useSid: boolean },
    ): any {
        if (options.url) {
            const urlDriverOptions = this.parseConnectionUrl(options.url) as {
                [key: string]: any
            }

            if (
                buildOptions &&
                buildOptions.useSid &&
                urlDriverOptions.database
            ) {
                urlDriverOptions.sid = urlDriverOptions.database
            }

            for (const key of Object.keys(urlDriverOptions)) {
                if (typeof urlDriverOptions[key] === "undefined") {
                    delete urlDriverOptions[key]
                }
            }

            return Object.assign({}, options, urlDriverOptions)
        }
        return Object.assign({}, options)
    }

    /**
     * buildDriverOptions for MongodDB only to support replica set
     *
     * @param options
     * @param buildOptions
     * @param buildOptions.useSid
     */
    static buildMongoDBDriverOptions(
        options: any,
        buildOptions?: { useSid: boolean },
    ): any {
        if (options.url) {
            const urlDriverOptions = this.parseMongoDBConnectionUrl(
                options.url,
            ) as { [key: string]: any }

            if (
                buildOptions &&
                buildOptions.useSid &&
                urlDriverOptions.database
            ) {
                urlDriverOptions.sid = urlDriverOptions.database
            }

            for (const key of Object.keys(urlDriverOptions)) {
                if (typeof urlDriverOptions[key] === "undefined") {
                    delete urlDriverOptions[key]
                }
            }

            return Object.assign({}, options, urlDriverOptions)
        }
        return Object.assign({}, options)
    }

    /**
     * Joins and shortens alias if needed.
     *
     * If the alias length is greater than the limit allowed by the current
     * driver, replaces it with a shortend string, if the shortend string
     * is still too long, it will then hash the alias.
     *
     * @param driver Current `Driver`.
     * @param driver.maxAliasLength
     * @param buildOptions Optional settings.
     * @param alias Alias parts.
     * @returns An alias that is no longer than the divers max alias length.
     */
    static buildAlias(
        { maxAliasLength }: Driver,
        buildOptions: { shorten?: boolean; joiner?: string } | undefined,
        ...alias: string[]
    ): string {
        const joiner = buildOptions?.joiner ?? "_"

        const newAlias = alias.length === 1 ? alias[0] : alias.join(joiner)

        if (
            maxAliasLength &&
            maxAliasLength > 0 &&
            newAlias.length > maxAliasLength
        ) {
            if (buildOptions?.shorten === true) {
                const shortenedAlias = shorten(newAlias)
                if (shortenedAlias.length < maxAliasLength) {
                    return shortenedAlias
                }
            }

            return hash(newAlias, { length: maxAliasLength })
        }

        return newAlias
    }

    /**
     * Normalizes a default expression for comparison with the form reported
     * back by PostgreSQL-compatible databases. Those databases lowercase
     * unquoted identifiers, wrap the whole expression in parentheses, add
     * parentheses around numeric literals and append type casts to
     * literals, so an expression such as
     * `EXTRACT(EPOCH FROM now()) * 1000` is reported as
     * `(extract(epoch from now()) * (1000)::numeric)`. Only casts on
     * numeric and quoted literals are removed: a cast on any other operand
     * can change the value, as in `sqrt(random()::int)`, so it is kept.
     * Quoted literals and double-quoted identifiers are left untouched,
     * since their contents and case are significant.
     *
     * @param value Default expression to normalize.
     * @returns The normalized expression.
     */
    static normalizeDefaultExpression(value: string): string {
        const segments: { text: string; quote: string | null }[] = []
        let current = ""
        let quote: string | null = null
        for (let i = 0; i < value.length; i++) {
            const char = value[i]
            if (quote !== null) {
                current += char
                if (char === quote) {
                    if (value[i + 1] === quote) {
                        current += quote
                        i++
                    } else {
                        segments.push({ text: current, quote })
                        current = ""
                        quote = null
                    }
                }
            } else if (char === "'" || char === '"') {
                if (current) segments.push({ text: current, quote: null })
                current = char
                quote = char
            } else {
                current += char
            }
        }
        if (current) segments.push({ text: current, quote })

        // A type name as it can appear after `::`, including schema
        // qualification, length or precision modifiers, multi-word names
        // such as `character varying` or `timestamp without time zone`,
        // and an array suffix.
        const typeName =
            "[a-z_][\\w]*(?:\\s*\\.\\s*[a-z_][\\w]*)?" +
            "(?:\\s*\\(\\s*\\d+(?:\\s*,\\s*\\d+)?\\s*\\))?" +
            "(?:\\s+(?:varying|precision|with\\s+time\\s+zone|" +
            "without\\s+time\\s+zone))?(?:\\s*\\[\\s*\\])?"
        const literalCast = new RegExp(
            "(\\(\\s*\\d+(?:\\.\\d+)?\\s*\\)|" +
                "\\b\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?)\\s*::\\s*" +
                typeName,
            "g",
        )
        const quotedLiteralCast = new RegExp("^(\\s*\\))?\\s*::\\s*" + typeName)

        let normalized = segments
            .map((segment, index) => {
                if (segment.quote !== null) return segment.text
                let text = segment.text.toLowerCase()
                // A cast directly after a quoted literal, as in
                // `'foo'::character varying`, was appended by the
                // database. Casts after double-quoted identifiers are
                // kept, since they apply to a named value.
                if (segments[index - 1]?.quote === "'") {
                    text = text.replace(quotedLiteralCast, "$1")
                }
                text = text
                    .replaceAll(literalCast, "$1")
                    .replaceAll(/\s+/g, " ")
                // Remove parentheses around numeric literals, repeatedly
                // for nested forms such as `((1000))`. This only runs on
                // unquoted text, so a text default such as `'(1000)'`
                // keeps its parentheses.
                let previous: string
                do {
                    previous = text
                    text = text.replaceAll(/\(\s*(\d+(?:\.\d+)?)\s*\)/g, "$1")
                } while (text !== previous)
                return text
            })
            .join("")
            .trim()

        // Remove parentheses wrapping the whole expression.
        while (
            normalized.startsWith("(") &&
            normalized.endsWith(")") &&
            DriverUtils.hasMatchingOuterParens(normalized)
        ) {
            normalized = normalized.slice(1, -1).trim()
        }

        return normalized
    }

    private static hasMatchingOuterParens(value: string): boolean {
        let depth = 0
        let quote: string | null = null
        for (let i = 0; i < value.length; i++) {
            const char = value[i]
            if (quote !== null) {
                if (char === quote) {
                    if (value[i + 1] === quote) {
                        i++
                    } else {
                        quote = null
                    }
                }
            } else if (char === "'" || char === '"') {
                quote = char
            } else if (char === "(") {
                depth++
            } else if (char === ")") {
                depth--
                if (depth === 0 && i !== value.length - 1) return false
            }
        }
        return depth === 0
    }

    // -------------------------------------------------------------------------
    // Private Static Methods
    // -------------------------------------------------------------------------

    /**
     * Extracts connection data from the connection url.
     *
     * @param url
     */
    private static parseConnectionUrl(url: string) {
        const type = url.split(":")[0]
        const firstSlashes = url.indexOf("//")
        const preBase = url.slice(firstSlashes + 2)
        const secondSlash = preBase.indexOf("/")
        const base =
            secondSlash === -1 ? preBase : preBase.slice(0, secondSlash)
        let afterBase =
            secondSlash === -1 ? undefined : preBase.slice(secondSlash + 1)
        // remove mongodb query params
        if (afterBase && afterBase.indexOf("?") !== -1) {
            afterBase = afterBase.slice(0, afterBase.indexOf("?"))
        }
        // normalize empty string to undefined so downstream ?? works correctly
        if (afterBase === "") afterBase = undefined

        const { username, password, hostAndPort } = this.parseCredentials(base)
        const [host, port] = hostAndPort.split(":")

        return {
            type: type,
            host: host,
            username: decodeURIComponent(username),
            password: decodeURIComponent(password),
            port: port ? parseInt(port) : undefined,
            database: afterBase ?? undefined,
        }
    }

    /**
     * Extracts connection data from the connection url for MongoDB to support replica set.
     *
     * @param url
     */
    private static parseMongoDBConnectionUrl(url: string) {
        const type = url.split(":")[0]
        const firstSlashes = url.indexOf("//")
        const preBase = url.slice(firstSlashes + 2)
        const secondSlash = preBase.indexOf("/")
        const base =
            secondSlash === -1 ? preBase : preBase.slice(0, secondSlash)
        let afterBase =
            secondSlash === -1 ? undefined : preBase.slice(secondSlash + 1)
        // normalize empty string to undefined so downstream ?? works correctly
        if (afterBase === "") afterBase = undefined
        let afterQuestionMark: string
        let host = undefined
        let port = undefined
        let hostReplicaSet = undefined
        let replicaSet = undefined

        const optionsObject: any = {}

        if (afterBase && afterBase.indexOf("?") !== -1) {
            // split params
            afterQuestionMark = afterBase.slice(afterBase.indexOf("?") + 1)

            const optionsList = afterQuestionMark.split("&")
            let optionKey: string
            let optionValue: string

            // create optionsObject for merge with connectionUrl object before return
            optionsList.forEach((optionItem) => {
                optionKey = optionItem.split("=")[0]
                optionValue = optionItem.split("=")[1]
                optionsObject[optionKey] = optionValue
            })

            // specific replicaSet value to set options about hostReplicaSet
            replicaSet = optionsObject["replicaSet"]
            afterBase = afterBase.slice(0, afterBase.indexOf("?"))
        }

        const { username, password, hostAndPort } = this.parseCredentials(base)

        // If replicaSet have value set It as hostlist, If not set like standalone host
        if (replicaSet) {
            hostReplicaSet = hostAndPort
        } else {
            ;[host, port] = hostAndPort.split(":")
        }

        const connectionUrl: any = {
            type: type,
            host: host,
            hostReplicaSet: hostReplicaSet,
            username: decodeURIComponent(username),
            password: decodeURIComponent(password),
            port: port ? parseInt(port) : undefined,
            database: afterBase ?? undefined,
        }

        // Loop to set every options in connectionUrl to object
        for (const [key, value] of Object.entries(optionsObject)) {
            connectionUrl[key] = value
        }

        return connectionUrl
    }

    private static parseCredentials(base: string): {
        username: string
        password: string
        hostAndPort: string
    } {
        const lastAtSign = base.lastIndexOf("@")
        if (lastAtSign === -1) {
            return { username: "", password: "", hostAndPort: base }
        }

        const hostAndPort = base.slice(lastAtSign + 1)
        const credentials = base.slice(0, lastAtSign)
        const colonIndex = credentials.indexOf(":")

        return colonIndex === -1
            ? { username: credentials, password: "", hostAndPort }
            : {
                  username: credentials.slice(0, colonIndex),
                  password: credentials.slice(colonIndex + 1),
                  hostAndPort,
              }
    }
}
