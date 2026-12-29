import {
    Column,
    Entity,
    PrimaryGeneratedColumn,
} from "../../../../../../../src"

export enum Clothing {
    MensAndWomens = "Men's and Women's",
    Kids = "Kids, 'small' (2-6)",
    Footwear = "Footwear",
}

@Entity()
export class SimpleExample {
    @PrimaryGeneratedColumn("increment")
    id: number

    @Column({ type: "simple-enum", enum: Clothing })
    clothing: Clothing
}
