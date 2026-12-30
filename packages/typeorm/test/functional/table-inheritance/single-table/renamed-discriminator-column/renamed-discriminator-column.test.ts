import "reflect-metadata"
import { expect } from "chai"
import type { DataSource } from "../../../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../utils/test-utils"
import { Channel } from "./entity/Channel"
import { IndexedChannel } from "./entity/IndexedChannel"
import { IndexedMailChannel } from "./entity/IndexedMailChannel"
import { MailChannel } from "./entity/MailChannel"
import { SnakeCaseChannel } from "./entity/SnakeCaseChannel"
import { SnakeCaseMailChannel } from "./entity/SnakeCaseMailChannel"
import { SnakeCaseNamingStrategy } from "./naming/SnakeCaseNamingStrategy"

describe("table-inheritance > single-table > renamed-discriminator-column", () => {
    describe("without an index", () => {
        let dataSources: DataSource[]
        before(async () => {
            dataSources = await createTestingConnections({
                entities: [Channel, MailChannel],
            })
        })
        beforeEach(() => reloadTestingDatabases(dataSources))
        after(() => closeTestingConnections(dataSources))

        it("should use the mapped property as the discriminator column", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const mail = new MailChannel()
                    mail.host = "localhost"
                    await dataSource.manager.save(mail)

                    const channels = await dataSource.manager.find(Channel)
                    expect(channels).to.have.length(1)
                    expect(channels[0]).to.be.instanceOf(MailChannel)
                    expect(channels[0].kind).to.equal("mail")

                    const found = await dataSource.manager.findOneBy(
                        MailChannel,
                        { kind: "mail" },
                    )
                    expect(found?.host).to.equal("localhost")
                }),
            ))
    })

    describe("with an index on the mapped property", () => {
        let dataSources: DataSource[]
        before(async () => {
            dataSources = await createTestingConnections({
                entities: [IndexedChannel, IndexedMailChannel],
            })
        })
        beforeEach(() => reloadTestingDatabases(dataSources))
        after(() => closeTestingConnections(dataSources))

        it("should not add a second index", () => {
            dataSources.forEach((dataSource) => {
                const metadata = dataSource.getMetadata(IndexedChannel)
                expect(metadata.indices).to.have.length(1)
            })
        })
    })

    describe("with a naming strategy", () => {
        let dataSources: DataSource[]
        before(async () => {
            dataSources = await createTestingConnections({
                entities: [SnakeCaseChannel, SnakeCaseMailChannel],
                namingStrategy: new SnakeCaseNamingStrategy(),
            })
        })
        beforeEach(() => reloadTestingDatabases(dataSources))
        after(() => closeTestingConnections(dataSources))

        it("should match the column name made by the naming strategy", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const mail = new SnakeCaseMailChannel()
                    mail.host = "localhost"
                    await dataSource.manager.save(mail)

                    const [channel] =
                        await dataSource.manager.find(SnakeCaseChannel)
                    expect(channel).to.be.instanceOf(SnakeCaseMailChannel)
                    expect(channel.channelKind).to.equal("mail")
                }),
            ))
    })
})
