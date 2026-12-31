import { DefaultNamingStrategy } from "../../../../../../src/naming-strategy/DefaultNamingStrategy"
import { snakeCase } from "../../../../../../src/util/StringUtils"

export class SnakeCaseNamingStrategy extends DefaultNamingStrategy {
    columnName(
        propertyName: string,
        customName: string,
        embeddedPrefixes: string[],
    ): string {
        return snakeCase(
            super.columnName(propertyName, customName, embeddedPrefixes),
        )
    }
}
