/**
 * Purge les AgentJob sourcing_request/sourcing_scan trop vieux pour être
 * honnêtes : un client qui attend depuis des jours ne doit PAS recevoir un
 * SMS de proposition quand le worker local démarre — la demande est morte,
 * elle a été traitée (ou perdue) par la voie manuelle.
 *
 * Usage : node scripts/cleanup-stale-agent-jobs.js [--days 2] [--dry]
 * Connexion : même env que le worker (.env.worker ou .env.local, MONGODB_URI).
 */
const path = require('path')
const envArg = process.argv.find((a) => a.startsWith('--env='))
require('dotenv').config({ path: envArg ? envArg.slice(6) : process.env.WORKER_ENV_FILE || '.env.local' })
require('dotenv').config()
const mongoose = require('mongoose')

const dry = process.argv.includes('--dry')
const daysArg = process.argv.find((a) => a.startsWith('--days='))
const days = daysArg ? Number(daysArg.slice(7)) : 2

async function main() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI manquant')
  await mongoose.connect(process.env.MONGODB_URI)
  const col = mongoose.connection.collection('agentjobs')
  const cutoff = new Date(Date.now() - days * 24 * 3600 * 1000)
  const filter = {
    type: { $in: ['sourcing_request', 'sourcing_scan'] },
    status: { $in: ['pending', 'running'] },
    createdAt: { $lt: cutoff },
  }
  const stale = await col.find(filter).toArray()
  console.log(`${stale.length} job(s) navigateur en attente/running depuis plus de ${days} j :`)
  for (const j of stale) console.log(` - ${j._id} ${j.type} ${j.status} créé ${j.createdAt?.toISOString?.()}`)
  if (dry || stale.length === 0) {
    console.log(dry ? '(dry-run, rien touché)' : 'rien à purger')
  } else {
    const r = await col.updateMany(filter, {
      $set: { status: 'failed', error: `purgé : demande trop vieille pour une réponse honnête (> ${days} j)` },
    })
    console.log(`purgés : ${r.modifiedCount}`)
  }
  await mongoose.disconnect()
}
main().catch((e) => { console.error(e.message); process.exit(1) })
