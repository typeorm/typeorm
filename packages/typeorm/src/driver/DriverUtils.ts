import type { Driver } from "./Driver"
import { hash, shorten } from "../util/StringUtils"
import { VersionUtils } from "../util/VersionUtils"
import type { MongoDataSourceOptions } from "./mongodb/MongoDataSourceOptions"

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

            return this.mergeUrlDriverOptions(options, urlDriverOptions)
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

            const mergedOptions = this.mergeUrlDriverOptions(
                options,
                urlDriverOptions,
            )

            // `type` in the explicit options is the driver name
            // ("mongodb"), while the parsed url value is the scheme
            // ("mongodb" or "mongodb+srv"); the scheme must win or
            // SRV cluster discovery is lost
            if (urlDriverOptions.type) {
                mergedOptions.type = urlDriverOptions.type
            }

            // the url authority is stored as hostReplicaSet when the
            // url names a replica set, so explicit host/replicaSet
            // options do not automatically override it
            if (mergedOptions.hostReplicaSet === "") {
                delete mergedOptions.hostReplicaSet
            }
            if (
                options.host !== undefined &&
                options.hostReplicaSet === undefined
            ) {
                // an explicit host wins over the url seed list
                delete mergedOptions.hostReplicaSet
            } else if (
                mergedOptions.host === undefined &&
                urlDriverOptions.hostReplicaSet &&
                (!mergedOptions.replicaSet ||
                    !mergedOptions.hostReplicaSet)
            ) {
                // replica set cleared (or seed list cleared) without
                // an explicit host: fall back to the first url seed
                // instead of the driver's 127.0.0.1 default
                const firstSeed =
                    urlDriverOptions.hostReplicaSet.split(",")[0]
                const seedMatch = firstSeed.match(
                    /^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/,
                )
                if (seedMatch) {
                    mergedOptions.host = seedMatch[1]
                    if (
                        mergedOptions.port === undefined &&
                        seedMatch[2]
                    ) {
                        mergedOptions.port = parseInt(seedMatch[2])
                    }
                }
                if (!mergedOptions.replicaSet) {
                    delete mergedOptions.hostReplicaSet
                }
            }

            return mergedOptions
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

    // -------------------------------------------------------------------------
    // Private Static Methods
    // -------------------------------------------------------------------------

    /**
     * Merges options parsed from a connection url with explicitly given
     * options. Explicit options take precedence over url parameters, as
     * documented ("other connection options will override parameters set
     * from url"), so url values only fill in what was not set explicitly.
     * `undefined` values are stripped from both sides first: an explicit
     * `undefined` must not overwrite a value parsed from the url.
     *
     * @param options
     * @param urlDriverOptions
     */
    private static mergeUrlDriverOptions<T extends object>(
        options: T,
        urlDriverOptions: { [key: string]: any },
    ): T & { [key: string]: any } {
        for (const key of Object.keys(urlDriverOptions)) {
            if (typeof urlDriverOptions[key] === "undefined") {
                delete urlDriverOptions[key]
            }
        }

        const explicitOptions: { [key: string]: any } = {}
        for (const key of Object.keys(options)) {
            const value = (options as { [key: string]: any })[key]
            if (typeof value !== "undefined") {
                explicitOptions[key] = value
            }
        }

        return Object.assign({}, urlDriverOptions, explicitOptions) as T & {
            [key: string]: any
        }
    }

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

            // MongoDB option names are case-insensitive and values
            // may be percent-encoded (e.g. `TLS=false`,
            // `tls=%66alse`); canonicalise known names so the parsed
            // options match the names the driver forwards
            const canonicalOptionNames = new Map(
                this.mongoDBOptionNames.map((name) => [
                    name.toLowerCase(),
                    name,
                ]),
            )

            // create optionsObject for merge with connectionUrl object before return
            optionsList.forEach((optionItem) => {
                const equalsIndex = optionItem.indexOf("=")
                const rawKey =
                    equalsIndex === -1
                        ? optionItem
                        : optionItem.slice(0, equalsIndex)
                const rawValue =
                    equalsIndex === -1
                        ? undefined
                        : optionItem.slice(equalsIndex + 1)
                const decodedKey = this.decodeUrlComponent(rawKey)
                optionKey =
                    canonicalOptionNames.get(decodedKey.toLowerCase()) ??
                    decodedKey
                optionValue =
                    rawValue === undefined
                        ? (undefined as unknown as string)
                        : this.decodeUrlComponent(rawValue)
                optionsObject[optionKey] = this.parseMongoDBOptionValue(
                    optionKey,
                    optionValue,
                )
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

    /**
     * MongoDB options that are booleans in `MongoDataSourceOptions` (plus
     * the boolean `MongoClientOptions` accepted in a connection string).
     * Values parsed from a connection url are strings, so without this
     * conversion e.g. `tls=false` would stay the truthy string `"false"`.
     */
    private static readonly mongoDBBooleanOptions: ReadonlySet<
        keyof MongoDataSourceOptions
    > =
        new Set([
            "directConnection",
            "forceServerObjectId",
            "ignoreUndefined",
            "loadBalanced",
            "monitorCommands",
            "noDelay",
            "promoteBuffers",
            "promoteLongs",
            "promoteValues",
            "raw",
            "retryReads",
            "retryWrites",
            "serializeFunctions",
            "ssl",
            "tls",
            "tlsAllowInvalidCertificates",
            "tlsAllowInvalidHostnames",
            "tlsInsecure",
        ])

    /**
     * Known MongoDB option names, used to canonicalise the
     * case-insensitive names found in a connection url. Typed as
     * keys of `MongoDataSourceOptions` so a misspelled or renamed
     * option is a compile error instead of a silent no-op.
     */
    private static readonly mongoDBOptionNames: ReadonlyArray<
        keyof MongoDataSourceOptions
    > = [
        "appName",
        "authMechanism",
        "authSource",
        "autoEncryption",
        "checkServerIdentity",
        "compressors",
        "connectTimeoutMS",
        "database",
        "directConnection",
        "driver",
        "family",
        "forceServerObjectId",
        "host",
        "hostReplicaSet",
        "ignoreUndefined",
        "loadBalanced",
        "localThresholdMS",
        "maxStalenessSeconds",
        "minPoolSize",
        "monitorCommands",
        "noDelay",
        "password",
        "pkFactory",
        "port",
        "promoteBuffers",
        "promoteLongs",
        "promoteValues",
        "proxyHost",
        "proxyPassword",
        "proxyPort",
        "proxyUsername",
        "raw",
        "readConcern",
        "readPreference",
        "readPreferenceTags",
        "replicaSet",
        "retryReads",
        "retryWrites",
        "serializeFunctions",
        "socketTimeoutMS",
        "ssl",
        "tls",
        "tlsAllowInvalidCertificates",
        "tlsAllowInvalidHostnames",
        "tlsCAFile",
        "tlsCertificateKeyFile",
        "tlsCertificateKeyFilePassword",
        "tlsInsecure",
        "type",
        "url",
        "username",
        "writeConcern",
    ]

    private static decodeUrlComponent(value: string): string {
        try {
            return decodeURIComponent(value)
        } catch {
            return value
        }
    }

    private static parseMongoDBOptionValue(
        key: string,
        value: string,
    ): string | boolean {
        if (
            this.mongoDBBooleanOptions.has(
                key as keyof MongoDataSourceOptions,
            )
        ) {
            if (value?.toLowerCase() === "true") return true
            if (value?.toLowerCase() === "false") return false
        }
        return value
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
