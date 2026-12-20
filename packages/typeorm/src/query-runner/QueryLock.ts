export class QueryLock {
    private tail?: Promise<void>

    async acquire(): Promise<() => void> {
        const previous = this.tail
        let release!: () => void
        const current = new Promise<void>((resolve) => {
            release = resolve
        })
        this.tail = current

        if (previous) {
            await previous
        }

        return () => {
            if (this.tail === current) {
                this.tail = undefined
            }
            release()
        }
    }
}
