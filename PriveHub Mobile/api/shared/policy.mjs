// Pure authorization rules, shared by service and unit tests.
export function active(account){return account?.status==='ACTIVE';}
export function adult(account){return active(account)&&account.ageStatus==='VERIFIED';}
export function creator(account){return adult(account)&&account.creatorStatus==='VERIFIED';}
export function admin(account){return active(account)&&account.role==='ADMIN';}
export function owns(account,channel){return creator(account)&&channel?.ownerId===account.id;}
export function discoverable(account,channel){return adult(account)&&channel?.status==='ACTIVE';}
