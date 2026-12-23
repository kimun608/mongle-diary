// Save the authenticated account ID once. Labels are relative to the viewer,
// so no Google profile names or addresses are copied into the diary.
export function attributeEntries(items, account, original) {
  if (!account?.cloud || !account.uid) return items
  return items.map(item => {
    const {authorUid, editedByUid, ...record} = item
    if (!original || original.example) return {...record, authorUid:account.uid}
    // Editing an old record cannot tell us who originally created it.
    if (original.authorUid) record.authorUid = original.authorUid
    record.editedByUid = account.uid
    return record
  })
}
