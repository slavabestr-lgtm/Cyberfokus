import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pendingCancellationIds, forgetCancellation, recoverCancellation, submitCancellation, confirmedRefund } from '../src/lib/cancellationRecovery.ts'

const id = '11111111-1111-4111-8111-111111111111'
const otherId = '22222222-2222-4222-8222-222222222222'
const userId = 'alice'
const refund = { success: true, booking_id: id, refund_kopecks: 9000, refund_percent: 75 }
const ok = data => ({data, error: null})
const fail = message => ({data: null, error: {message}})
function memory() {
  const map = new Map()
  return { get length() { return map.size }, getItem: k => map.get(k) ?? null, setItem: (k,v) => map.set(k,v), removeItem:k=>map.delete(k), key:i=>[...map.keys()][i] ?? null }
}
const never = () => { throw new Error('must not call') }

test('marks before cancel; successful 75% result verified; marker kept until UI commits', async()=> {
  const storage = memory()
  const result = await submitCancellation({storage,userId,bookingId:id,cancel:async()=>{
    assert.deepEqual(pendingCancellationIds(storage,userId),[id]); return ok(refund)
  }, status:never})
  assert.deepEqual(result,{kind:'confirmed',refund})
  assert.deepEqual(pendingCancellationIds(storage,userId),[id]); forgetCancellation(storage,userId,id)
  assert.deepEqual(pendingCancellationIds(storage,userId),[])
})
test('server commits refund, response lost, recovery only reads and cannot refund twice', async()=>{
  const storage=memory(); let calls=0, balance=49000
  const outcome=await submitCancellation({storage,userId,bookingId:id,cancel:async()=>{calls++;balance+=9000;throw Error('response lost')},status:async()=>ok(refund)})
  assert.equal(outcome.kind,'confirmed'); assert.equal(calls,1); assert.equal(balance,58000)
})
test('connection disappears, marker survives reload; recovery later does not issue cancellation',async()=>{
  const storage=memory(); let calls=0
  const first=await submitCancellation({storage,userId,bookingId:id,cancel:async()=>{calls++;throw Error('offline')},status:async()=>{throw Error('offline')}})
  assert.equal(first.kind,'pending'); const pending=pendingCancellationIds(storage,userId); assert.deepEqual(pending,[id]);
  const recovered=await recoverCancellation(pending[0],async()=>ok(refund)); assert.deepEqual(recovered,refund)
  forgetCancellation(storage,userId,id); assert.equal(calls,1); assert.deepEqual(pendingCancellationIds(storage,userId),[])
})
test('unknown stays pending; wrong account cannot find marker',async()=>{
  const storage=memory(); const result=await submitCancellation({storage,userId,bookingId:id,cancel:async()=>fail('BOOKING_NOT_AVAILABLE'),status:async()=>ok({success:false})})
  assert.equal(result.kind,'pending'); assert.deepEqual(pendingCancellationIds(storage,'bob'),[]); assert.deepEqual(pendingCancellationIds(storage,userId),[id])
})
test('explicit retry first reads prior result; 100% admin refund preserved',async()=>{
  const storage=memory(); await submitCancellation({storage,userId,bookingId:id,cancel:async()=>fail('network failure'),status:async()=>ok({success:false})})
  const admin={...refund,refund_kopecks:12000,refund_percent:100}
  const result=await submitCancellation({storage,userId,bookingId:id,cancel:never,status:async()=>ok(admin)})
  assert.deepEqual(result,{kind:'confirmed',refund:admin})
})
test('definite rejection preserves balance and clears marker',async()=>{
  const storage=memory(); const result=await submitCancellation({storage,userId,bookingId:id,cancel:async()=>fail('CANCELLATION_TOO_LATE'),status:async()=>ok({success:false})})
  assert.deepEqual(result,{kind:'rejected',message:'CANCELLATION_TOO_LATE'}); assert.deepEqual(pendingCancellationIds(storage,userId),[])
})
test('storage denied: no cancellation request sent',async()=>{
  const storage=memory(); storage.setItem=()=>{throw Error('denied')}; let calls=0
  const result=await submitCancellation({storage,userId,bookingId:id,cancel:async()=>{calls++;return ok(refund)},status:never})
  assert.equal(result.kind,'storage_failed'); assert.equal(calls,0)
})
test('malformed and mismatched server replies never assert success',async()=>{
  for(const data of [{...refund,booking_id:otherId},{...refund,refund_kopecks:-1},{...refund,refund_kopecks:0.1},{...refund,refund_percent:99},{success:true},null]) {
    assert.equal(confirmedRefund(data,id),null); assert.equal(await recoverCancellation(id,async()=>ok(data)),null)
  }
})
test('snapshot filters malformed keys and other accounts',async()=>{
  const storage=memory(); storage.setItem('cyberfocus:cancellation:v1:{bad','pending');
  await submitCancellation({storage,userId,bookingId:id,cancel:async()=>fail('offline'),status:async()=>ok({success:false})})
  await submitCancellation({storage,userId:'bob',bookingId:otherId,cancel:async()=>fail('offline'),status:async()=>ok({success:false})})
  assert.deepEqual(pendingCancellationIds(storage,userId),[id]); assert.deepEqual(pendingCancellationIds(storage,'bob'),[otherId])
})

test('completed booking rejection clears marker', async () => {
  const storage = memory()
  let calls = 0

  const result = await submitCancellation({
    storage,
    userId,
    bookingId: id,
    cancel: async () => {
      calls++
      return fail('BOOKING_ALREADY_COMPLETED')
    },
    status: async () => ok({ success: false })
  })

  assert.deepEqual(result, {
    kind: 'rejected',
    message: 'BOOKING_ALREADY_COMPLETED'
  })

  assert.equal(calls, 1)
  assert.deepEqual(pendingCancellationIds(storage, userId), [])
})
