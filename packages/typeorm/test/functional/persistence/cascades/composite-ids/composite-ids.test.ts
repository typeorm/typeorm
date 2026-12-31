import { expect } from "chai"
import "reflect-metadata"
import type { DataSource, EntityManager } from "../../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../utils/test-utils"
import { Chapter } from "./entity/Chapter"
import { Course } from "./entity/Course"
import { Employee } from "./entity/Employee"
import { Friendship } from "./entity/Friendship"
import { Language } from "./entity/Language"
import { Page } from "./entity/Page"
import { Person } from "./entity/Person"
import { Profile } from "./entity/Profile"
import { Tag } from "./entity/Tag"
import { VideoPage } from "./entity/VideoPage"

// GitHub issue #3095
describe("persistence > cascades > composite ids", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [
                Chapter,
                Course,
                Employee,
                Friendship,
                Language,
                Page,
                Person,
                Profile,
                Tag,
                VideoPage,
            ],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    const forEachManager = (test: (manager: EntityManager) => Promise<void>) =>
        Promise.all(dataSources.map(({ manager }) => test(manager)))

    for (const target of [Person, Employee]) {
        describe(`children of ${target.name}`, () => {
            beforeEach(() =>
                forEachManager(async (manager) => {
                    await manager.insert(target, [
                        { id: 1, name: "Timber" },
                        { id: 2, name: "Umed" },
                    ])
                    await manager.insert(Language, [
                        { personId: 1, code: "en", score: 1 },
                        { personId: 1, code: "sr", score: 2 },
                        { personId: 2, code: "en", score: 3 },
                    ])
                }),
            )

            it("should insert, update and remove one-to-many children", () =>
                forEachManager(async (manager) => {
                    await manager.save(target, {
                        id: 1,
                        languages: [
                            { code: "en", score: 10 },
                            { code: "ja", score: 4 },
                        ],
                    })

                    const languages = await manager.find(Language, {
                        order: { personId: "ASC", code: "ASC" },
                    })
                    expect(languages).to.deep.equal([
                        { personId: 1, code: "en", score: 10 },
                        { personId: 1, code: "ja", score: 4 },
                        { personId: 2, code: "en", score: 3 },
                    ])
                }))

            it("should update a one-to-one child", () =>
                forEachManager(async (manager) => {
                    await manager.insert(Profile, {
                        personId: 1,
                        description: "old",
                    })
                    await manager.save(target, {
                        id: 1,
                        profile: { description: "new" },
                    })

                    expect(await manager.find(Profile)).to.deep.equal([
                        { personId: 1, description: "new" },
                    ])
                }))

            it("should not change ids of other relations to the same entity", () =>
                forEachManager(async (manager) => {
                    await manager.insert(Friendship, {
                        personId: 1,
                        friendId: 2,
                        description: "old",
                    })
                    await manager.save(target, {
                        id: 1,
                        friendships: [{ friendId: 2, description: "new" }],
                    })

                    expect(await manager.find(Friendship)).to.deep.equal([
                        { personId: 1, friendId: 2, description: "new" },
                    ])
                }))

            it("should update a child which is linked by multiple relations", () =>
                forEachManager(async (manager) => {
                    await manager.insert(Friendship, {
                        personId: 1,
                        friendId: 1,
                        description: "old",
                    })
                    const friendship = manager.create(Friendship, {
                        description: "new",
                    })
                    await manager.save(target, {
                        id: 1,
                        friendships: [friendship],
                        friendOf: [friendship],
                    })

                    expect(await manager.find(Friendship)).to.deep.equal([
                        { personId: 1, friendId: 1, description: "new" },
                    ])
                }))
        })
    }

    describe("nested children", () => {
        beforeEach(() =>
            forEachManager(async (manager) => {
                await manager.insert(Course, { id: 1 })
                await manager.insert(Chapter, { courseId: 1, position: 1 })
                await manager.insert(VideoPage, [
                    {
                        courseId: 1,
                        chapterPosition: 1,
                        position: 1,
                        title: "one",
                    },
                    {
                        courseId: 1,
                        chapterPosition: 1,
                        position: 2,
                        title: "two",
                    },
                ])
                await manager.insert(Tag, [{ id: 1 }, { id: 2 }])
            }),
        )

        it("should insert, update and remove children", () =>
            forEachManager(async (manager) => {
                const changedPage = new VideoPage()
                changedPage.position = 1
                changedPage.title = "changed"
                const newPage = new VideoPage()
                newPage.position = 3
                newPage.title = "three"
                await manager.save(Course, {
                    id: 1,
                    chapters: [{ position: 1, pages: [changedPage, newPage] }],
                })

                const pages = await manager.find(Page, {
                    order: { position: "ASC" },
                })
                expect(
                    pages.map(({ position, title }) => [position, title]),
                ).to.deep.equal([
                    [1, "changed"],
                    [3, "three"],
                ])
                expect(await manager.count(Chapter)).to.equal(1)
            }))

        it("should change many-to-many relations of children", () =>
            forEachManager(async (manager) => {
                const saveTags = (tags: Tag[]) =>
                    manager.save(Course, {
                        id: 1,
                        chapters: [{ position: 1, tags }],
                    })
                const findTags = async () => {
                    const chapter = await manager.findOneOrFail(Chapter, {
                        where: { courseId: 1, position: 1 },
                        relations: { tags: true },
                    })
                    return chapter.tags
                }

                await saveTags([{ id: 1 }])
                expect(await findTags()).to.deep.equal([{ id: 1 }])

                await saveTags([{ id: 2 }])
                expect(await findTags()).to.deep.equal([{ id: 2 }])
            }))
    })
})
