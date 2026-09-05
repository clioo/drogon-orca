export const reviewKey = (event) => JSON.stringify([event.repo, event.actor, event.review])
export const deliveryKey = (event) => JSON.stringify([event.repo, event.actor, event.id])
export const jobId = (key, sequence) => JSON.stringify([key, sequence])
