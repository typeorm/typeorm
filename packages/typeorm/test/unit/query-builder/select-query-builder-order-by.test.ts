import { expect } from "chai"
import { DataSource } from "../../../src/data-source/DataSource"
import { EntitySchema } from "../../../src/entity-schema/EntitySchema"
import type { SelectQueryBuilder } from "../../../src/query-builder/SelectQueryBuilder"

// Regression tests for https://github.com/typeorm/typeorm/issues/8213
// (leftJoinAndSelect + orderBy + take/skip crashing in
// createOrderByCombinedWithSelectExpression). These run without a
// database: metadata is built for a postgres-flavoured DataSource that
// never connects, and only the pagination order-by resolution is called.
describe("SelectQueryBuilder pagination order-by resolution", () => {
    const Category = new EntitySchema({
        name: "Category8213",
        tableName: "category",
        columns: {
            id: { type: Number, primary: true, generated: true },
            name: { type: String, name: "cat_name" },
        },
    })
    const Post = new EntitySchema({
        name: "Post8213",
        tableName: "post",
        columns: {
            id: { type: Number, primary: true, generated: true },
            title: { type: String },
        },
        relations: {
            category: {
                type: "many-to-one",
                target: "Category8213",
                joinColumn: true,
            },
        },
    })

    let dataSource: DataSource

    before(async () => {
        dataSource = new DataSource({
            type: "postgres",
            host: "localhost",
            entities: [Post, Category],
        })
        // buildMetadatas is protected; it does not open a connection
        await (dataSource as any).buildMetadatas()
    })

    const resolve = (qb: SelectQueryBuilder<any>) =>
        (qb as any).createOrderByCombinedWithSelectExpression("distinctAlias")

    const baseQuery = () =>
        dataSource
            .createQueryBuilder()
            .select("post")
            .from("Post8213", "post")
            .leftJoinAndSelect("post.category", "category")
            .take(10)
            .skip(0)

    it("resolves order-by on a joined entity column", () => {
        const [selects, orderBys] = resolve(
            baseQuery().orderBy("category.name", "ASC"),
        )
        expect(selects).to.equal('"distinctAlias"."category_cat_name"')
        expect(orderBys).to.deep.equal({
            '"distinctAlias"."category_cat_name"': "ASC",
        })
    })

    it("resolves order-by on a raw table join alias without metadata", () => {
        const [selects, orderBys] = resolve(
            baseQuery()
                .leftJoin("extra_table", "extra", "extra.post_id = post.id")
                .addSelect("extra.score", "extra_score")
                .orderBy("extra.score", "DESC"),
        )
        expect(selects).to.equal('"distinctAlias"."extra_score"')
        expect(orderBys).to.deep.equal({
            '"distinctAlias"."extra_score"': "DESC",
        })
    })

    it("resolves order-by on a subquery join alias without metadata", () => {
        const [selects, orderBys] = resolve(
            baseQuery()
                .leftJoin(
                    (subQuery) =>
                        subQuery
                            .select("c.id", "cid")
                            .addSelect("COUNT(*)", "cnt")
                            .from("category", "c")
                            .groupBy("c.id"),
                    "stats",
                    "stats.cid = category.id",
                )
                .addSelect("stats.cnt", "stats_cnt")
                .orderBy("stats.cnt", "DESC"),
        )
        expect(selects).to.equal('"distinctAlias"."stats_cnt"')
        expect(orderBys).to.deep.equal({
            '"distinctAlias"."stats_cnt"': "DESC",
        })
    })

    it("resolves order-by on an unaliased raw table selection by its column name", () => {
        const [selects, orderBys] = resolve(
            baseQuery()
                .leftJoin("extra_table", "extra", "extra.post_id = post.id")
                .addSelect("extra.score")
                .orderBy("extra.score", "DESC"),
        )
        // the inner query projects `extra.score` as `score`, so the
        // pagination query must not reference `extra_score`
        expect(selects).to.equal('"distinctAlias"."score"')
        expect(orderBys).to.deep.equal({
            '"distinctAlias"."score"': "DESC",
        })
    })

    it("resolves order-by on an unaliased subquery selection by its column name", () => {
        const [selects, orderBys] = resolve(
            baseQuery()
                .leftJoin(
                    (subQuery) =>
                        subQuery
                            .select("c.id", "cid")
                            .addSelect("COUNT(*)", "cnt")
                            .from("category", "c")
                            .groupBy("c.id"),
                    "stats",
                    "stats.cid = category.id",
                )
                .addSelect("stats.cnt")
                .orderBy("stats.cnt", "DESC"),
        )
        expect(selects).to.equal('"distinctAlias"."cnt"')
        expect(orderBys).to.deep.equal({
            '"distinctAlias"."cnt"': "DESC",
        })
    })

    it("resolves order-by on a selected expression by its alias", () => {
        const [selects, orderBys] = resolve(
            baseQuery()
                .addSelect("LOWER(category.name)", "lower_name")
                .orderBy("LOWER(category.name)", "ASC"),
        )
        expect(selects).to.equal('"distinctAlias"."lower_name"')
        expect(orderBys).to.deep.equal({
            '"distinctAlias"."lower_name"': "ASC",
        })
    })

    it("does not emit empty select fragments for unresolvable criteria", () => {
        const [selects, orderBys] = resolve(
            baseQuery()
                .orderBy("RANDOM()", "ASC")
                .addOrderBy("category.name", "DESC"),
        )
        expect(selects).to.equal('"distinctAlias"."category_cat_name"')
        expect(orderBys).to.deep.equal({
            "RANDOM()": "ASC",
            '"distinctAlias"."category_cat_name"': "DESC",
        })
    })
})
