import {
    createQueryBuilder,
    getConnection,
    getManager,
    getMongoManager,
    getMongoRepository,
    getRepository,
    getTreeRepository,
} from "typeorm"

// The connection name was the last argument of these functions
const users = getRepository(User, "reports")
const categories = getTreeRepository(Category, "reports")
const logs = getMongoRepository(Log, "logs")
const mongoManager = getMongoManager("logs")
const query = createQueryBuilder(User, "user", "reports")

async function load(name: string) {
    // The name is not always a string literal
    await getManager(name).save(user)

    if (await getManager("reports").exists(User)) {
        return getConnection(process.env.CONNECTION).manager
    }

    while (await getManager("reports").exists(User)) {
        await wait()
    }

    // "default" is the connection without a name
    await getManager("default").save(user)
    return getRepository(User, "default").find()
}

class UserService {
    repository = getRepository(User, "reports")
}

function count(repository = getRepository(User, "reports")) {
    return repository.count()
}
