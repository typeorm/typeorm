import type { QueryResultCache } from "./QueryResultCache"
import type { QueryResultCacheOptions } from "./QueryResultCacheOptions"
import { PlatformTools } from "../platform/PlatformTools"
import type { DataSource } from "../data-source/DataSource"
import type { QueryRunner } from "../query-runner/QueryRunner"
import { TypeORMError } from "../error/TypeORMError"

/**
 * Caches query result into Redis database.
 */
export class RedisQueryResultCache implements QueryResultCache {
    // -------------------------------------------------------------------------
    // Protected Properties
    // -------------------------------------------------------------------------

    /**
     * Redis module instance loaded dynamically.
     */
    protected redis: any

    /**
     * Connected redis client.
     */
    protected client: any

    /**
     * Type of the Redis Client (redis or ioredis).
     */
    protected clientType: "redis" | "ioredis" | "ioredis/cluster"

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    constructor(
        protected dataSource: DataSource,
        clientType: "redis" | "ioredis" | "ioredis/cluster",
    ) {
        this.clientType = clientType
        this.redis = this.loadRedis()
    }

    // -------------------------------------------------------------------------
    // Public Methods
    // -------------------------------------------------------------------------

    /**
     * Creates a connection with given cache provider.
     */
    async connect(): Promise<void> {
        const cacheOptions: any = this.dataSource.options.cache
        if (this.clientType === "redis") {
            const clientOptions = {
                ...cacheOptions?.options,
            }

            this.client = this.redis.createClient(clientOptions)

            if (
                typeof this.dataSource.options.cache === "object" &&
                this.dataSource.options.cache.ignoreErrors
            ) {
                this.client.on("error", (err: any) => {
                    this.dataSource.logger.log("warn", err)
                })
            }

            await this.client.connect()
        } else if (this.clientType === "ioredis") {
            if (cacheOptions?.port) {
                if (cacheOptions.options) {
                    this.client = new this.redis(
                        cacheOptions.port,
                        cacheOptions.options,
                    )
                } else {
                    this.client = new this.redis(cacheOptions.port)
                }
            } else if (cacheOptions?.options) {
                this.client = new this.redis(cacheOptions.options)
            } else {
                this.client = new this.redis()
            }
        } else if (this.clientType === "ioredis/cluster") {
            if (cacheOptions?.options && Array.isArray(cacheOptions.options)) {
                this.client = new this.redis.Cluster(cacheOptions.options)
            } else if (cacheOptions?.options?.startupNodes) {
                this.client = new this.redis.Cluster(
                    cacheOptions.options.startupNodes,
                    cacheOptions.options.options,
                )
            } else {
                throw new TypeORMError(
                    `options.startupNodes required for ${this.clientType}.`,
                )
            }
        }
    }

    /**
     * Disconnects the connection
     */
    async disconnect(): Promise<void> {
        const client = this.client
        this.client = undefined
        await client.quit()
    }

    /**
     * Creates table for storing cache if it does not exist yet.
     *
     * @param queryRunner
     */
    async synchronize(queryRunner: QueryRunner): Promise<void> {}

    /**
     * Get data from cache.
     * Returns cache result if found.
     * Returns undefined if result is not cached.
     *
     * @param options
     * @param queryRunner
     */
    async getFromCache(
        options: QueryResultCacheOptions,
        queryRunner?: QueryRunner,
    ): Promise<QueryResultCacheOptions | undefined> {
        const identifier =
            options.identifier === "" ? undefined : options.identifier
        const key = identifier ?? options.query
        if (!key) return undefined

        const result = await this.client.get(key)
        return result ? JSON.parse(result) : undefined
    }

    /**
     * Checks if cache is expired or not.
     *
     * @param savedCache
     */
    isExpired(savedCache: QueryResultCacheOptions): boolean {
        return savedCache.time! + savedCache.duration < Date.now()
    }

    /**
     * Stores given query result in the cache.
     *
     * @param options
     * @param savedCache
     * @param queryRunner
     */
    async storeInCache(
        options: QueryResultCacheOptions,
        savedCache: QueryResultCacheOptions,
        queryRunner?: QueryRunner,
    ): Promise<void> {
        const identifier =
            options.identifier === "" ? undefined : options.identifier
        const key = identifier ?? options.query
        if (!key) return

        const value = JSON.stringify(options)
        const duration = options.duration

        if (this.isNodeRedisClient()) {
            await this.client.set(key, value, {
                expiration: {
                    type: "PX",
                    value: duration,
                },
            })
        } else {
            await this.client.set(key, value, "PX", duration)
        }
    }

    /**
     * Clears everything stored in the cache.
     *
     * @param queryRunner
     */
    async clear(queryRunner?: QueryRunner): Promise<void> {
        if (this.isNodeRedisClient()) {
            await this.client.flushDb()
        } else if (this.clientType === "ioredis/cluster") {
            // FLUSHDB only clears the node it is sent to. CLUSTER INFO waits
            // until the client is ready. The refresh adds masters back whose
            // connection was closed.
            await this.client.cluster("INFO")
            await new Promise<void>((resolve, reject) => {
                this.client.refreshSlotsCache((error?: Error | null) =>
                    error ? reject(error) : resolve(),
                )
            })
            const masters = this.client.nodes("master")
            if (masters.length === 0) {
                throw new TypeORMError(
                    "Cannot clear the cache because no master nodes were found in the Redis cluster.",
                )
            }
            await Promise.all(masters.map((node: any) => node.flushdb()))
        } else {
            await this.client.flushdb()
        }
    }

    /**
     * Removes all cached results by given identifiers from cache.
     *
     * @param identifiers
     * @param queryRunner
     */
    async remove(
        identifiers: string[],
        queryRunner?: QueryRunner,
    ): Promise<void> {
        if (this.clientType === "ioredis/cluster") {
            // A single DEL fails if the keys belong to different hash slots
            await Promise.all(
                identifiers.map((identifier) => this.client.del(identifier)),
            )
        } else {
            await this.client.del(identifiers)
        }
    }

    // -------------------------------------------------------------------------
    // Protected Methods
    // -------------------------------------------------------------------------

    /**
     * Removes a single key from redis database.
     *
     * @param key
     */
    protected async deleteKey(key: string): Promise<void> {
        await this.client.del([key])
    }

    /**
     * Loads redis dependency.
     */
    protected loadRedis(): any {
        try {
            if (this.clientType === "ioredis/cluster") {
                return PlatformTools.load("ioredis")
            } else {
                return PlatformTools.load(this.clientType)
            }
        } catch {
            throw new TypeORMError(
                `Cannot use cache because ${this.clientType} is not installed. Please run "npm i ${this.clientType}".`,
            )
        }
    }

    private isNodeRedisClient(): boolean {
        return this.clientType === "redis"
    }
}
