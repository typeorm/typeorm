import {
    Column,
    Entity,
    PrimaryGeneratedColumn,
} from "../../../../../../../src"

@Entity()
export class Measurement {
    @PrimaryGeneratedColumn()
    id: number

    @Column("float", { default: 10.5 })
    float: number

    @Column("double", { default: 0.1 })
    double: number

    @Column("double precision", { default: -2.75 })
    doublePrecision: number

    @Column("real", { default: 0.5 })
    real: number

    @Column("float", { default: Math.PI })
    rounded: number

    @Column("float", { default: 10.00005001 })
    singlePrecision: number

    @Column("double", { default: 1e-7 })
    small: number

    @Column("double", { default: 1.5e25 })
    large: number

    @Column("float", { default: 10.5, precision: 5, scale: 2 })
    withScale: number

    @Column("float", { default: 1234567.89, precision: 10, scale: 2 })
    largeWithScale: number

    @Column("decimal", { default: 10, precision: 5 })
    decimal: number
}
