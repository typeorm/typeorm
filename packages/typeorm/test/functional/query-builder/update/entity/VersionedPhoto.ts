import { Entity } from "../../../../../src/decorator/entity/Entity"
import { PrimaryGeneratedColumn } from "../../../../../src/decorator/columns/PrimaryGeneratedColumn"
import { Column } from "../../../../../src/decorator/columns/Column"
import { VersionColumn } from "../../../../../src/decorator/columns/VersionColumn"
import { Counters } from "./Counters"

@Entity()
export class VersionedPhoto {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    url: string

    @Column(() => Counters)
    counters: Counters

    @VersionColumn()
    version: number
}
