import assert from 'node:assert/strict'
import test from 'node:test'
import {createWindowActivityBridge} from '../../../src/preload/window-activity-bridge'

test('only booleans cross the activity bridge, including for cached replay',async()=>{
 const bridge=createWindowActivityBridge(),seen:boolean[]=[]
 for(const input of [null,1,'true',{active:true},undefined])bridge.receive(input)
 bridge.subscribe(value=>seen.push(value));await Promise.resolve();assert.deepEqual(seen,[])
 bridge.receive(false);bridge.receive(true);assert.deepEqual(seen,[false,true])
 const late:boolean[]=[];bridge.subscribe(value=>late.push(value));await Promise.resolve();assert.deepEqual(late,[true])
})
test('unsubscribed or superseded queued replays cannot restore stale foreground state',async()=>{
 const bridge=createWindowActivityBridge(),seen:boolean[]=[];bridge.receive(true)
 const stop=bridge.subscribe(value=>seen.push(value));stop();await Promise.resolve();assert.equal(seen.length,0)
 bridge.subscribe(value=>seen.push(value));bridge.receive(false);await Promise.resolve();assert.deepEqual(seen,[false])
})
