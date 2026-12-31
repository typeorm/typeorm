// The connection name was the last argument of these functions
// TODO(typeorm-v1): named connections were removed in v1 — this used the connection `"reports"`, wire up its DataSource and reference it here
// TODO(typeorm-v1): `dataSource` is not defined — inject or import your DataSource instance
const users = dataSource.getRepository(User)
// TODO(typeorm-v1): named connections were removed in v1 — this used the connection `"reports"`, wire up its DataSource and reference it here
const categories = dataSource.getTreeRepository(Category)
// TODO(typeorm-v1): named connections were removed in v1 — this used the connection `"logs"`, wire up its DataSource and reference it here
const logs = dataSource.getMongoRepository(Log)
// TODO(typeorm-v1): named connections were removed in v1 — this used the connection `"logs"`, wire up its DataSource and reference it here
const mongoManager = dataSource.mongoManager
// TODO(typeorm-v1): named connections were removed in v1 — this used the connection `"reports"`, wire up its DataSource and reference it here
const query = dataSource.createQueryBuilder(User, "user")

async function load(name: string) {
    // The name is not always a string literal
    // TODO(typeorm-v1): named connections were removed in v1 — this used the connection `name`, wire up its DataSource and reference it here
    await dataSource.manager.save(user)

    // TODO(typeorm-v1): named connections were removed in v1 — this used the connection `"reports"`, wire up its DataSource and reference it here
    if (await dataSource.manager.exists(User)) {
        // TODO(typeorm-v1): named connections were removed in v1 — this used the connection `process.env.CONNECTION`, wire up its DataSource and reference it here
        return dataSource.manager
    }

    // TODO(typeorm-v1): named connections were removed in v1 — this used the connection `"reports"`, wire up its DataSource and reference it here
    while (await dataSource.manager.exists(User)) {
        await wait()
    }

    // "default" is the connection without a name
    await dataSource.manager.save(user)
    return dataSource.getRepository(User).find()
}

class UserService {
    // TODO(typeorm-v1): named connections were removed in v1 — this used the connection `"reports"`, wire up its DataSource and reference it here
    repository = dataSource.getRepository(User)
}

// TODO(typeorm-v1): named connections were removed in v1 — this used the connection `"reports"`, wire up its DataSource and reference it here
function count(repository = dataSource.getRepository(User)) {
    return repository.count()
}
