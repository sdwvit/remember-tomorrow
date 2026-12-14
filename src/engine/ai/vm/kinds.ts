// Node kinds of the script trees (the `type` word of rtq.gen nodes). Named after what the Execute / Evaluate / Calculate
// dispatchers do with them (native Execute g_00442c90 table 0x443668, Evaluate g_0044a260, Calculate g_004480b0).
// Kinds marked "?" are decoded from the pretty dump only, not yet from the native handler.
export const Kind = {
  intVar: 3, //             int64 variable by id (read: 004480b0 case 0, write: 0043da40)
  stringVar: 5, //         string variable by id
  rule: 9, //              method body / top rule: runs its first child (Execute case 1)
  classBlock: 10, //       class declaration block (Execute case 1)
  ifThenElse: 12, //       Execute case 2
  inlineCall: 27, //       ? call method by id (0043de10)
  integer: 30, //          literal int32
  multiply: 31,
  divide: 32, //            zero divisor: native logs "Zero Divide, 1 assumed" and yields 1
  add: 33,
  subtract: 34,
  string: 35, //           literal string
  concat: 36,
  and: 39,
  or: 40,
  not: 41,
  equal: 42, //            00449b90
  greaterThan: 43, //      00449de0: first operand > second
  lessThan: 44, //         00449ef0: first operand < second
  block: 47, //            runs children in order (Execute case 0xe)
  userFunc: 49, //         host call, v = UserFunc id, one block child = arguments (0043f190)
  whileLoop: 51, //        Execute case 0x11
  returnStatement: 54,
  stopRule: 15, //         native case 4: DAT_005b440c = 1
  returnValue: 16, //      native case 5: store the value in the return cell, then stop
  emitEvent: 70, //        evaluate a string and dispatch it as an event (00441820)
  compoundAssign: 111, //  variable op= value, op by v: 0 add, 1 subtract, 2 multiply, 3 divide (0043dd30)
  compoundAttrAssign: 112, // attribute op= value, same ops (004403d0)
  weightedChoice: 25, //   calc: pick a 1-based option by weights, remembered per (this, v) until an event clears it (00447ae0)
  listIndexOf: 85, //     calc: 1-based index of an item in a list, 0 when absent (00435ab0)
  listLength: 95, //       calc: number of list items (004359f0)
  listGet: 84, //          calc: item at a 1-based index
  listClear: 96, //        exec: drop every item (00435990) //  Execute case 0x12
  scope: 61, //            class scope number constant
  attrDecl: 62, //         declare an attribute with default (0043f560)
  attrSet: 63, //          set an attribute of an object (00440100)
  attrGet: 64, //          read an attribute of an object (004480b0 case 0x11)
  eventPattern: 71, //     string pattern wrapper of an ON trigger
  onTrigger: 72, //        register an event handler (004415b0)
  varDecl: 74,
  methodDecl: 88, //       v = method id, text = name, child = scope (0043f8c0)
  call: 90, //             call a method of the current object (0043e480)
  objectRef: 101, //       object-reference variable by id; id 0 is the current `this`
  enterObject: 103, //     push `this` (0043d9d0)
  leaveObject: 104, //     pop `this` (0043d980)
  listInsert: 79, //       list op by v: 0 push front, 1 push back, 2 insert at index (00441b40)
  listRemove: 80, //       list op by v: 0 pop front, 1 pop back, 2 remove at index, 3 remove first match, 4 remove all matches (00441ea0)
  objectWrapper: 81, //    wraps an object operand of a list item / reference attribute
  inheritScope: 107, //    make a scope inherit another: copies missing attributes and methods (0043c5e0)
  // player conversation kinds (native: text buffers DAT_005b4404/4408, option arrays DAT_00518330/005182b0)
  say: 22, //              Execute case 7: append text to the dialog text
  sayOption: 23, //        Execute case 8: add a menu option (label, value)
  askMenu: 24, //          Execute case 9 / Calculate case 2: show the dialog, wait for an option, yield its value
  showDialog: 28, //       Execute case 0xc: show the dialog without waiting
  clearSay: 60, //         Execute case 0x17: empty the dialog text
  switchOn: 13, //         Execute case 3 (00441240): run the first case group whose labels contain the value, else the default body
  caseGroup: 14, //        labels block + body of a switch (read by switchOn, never executed alone)
  caseRange: 46, //        lo..hi label of a case group or set (native type 0x2e)
  conversationName: 21, // name of a conversation method (string holder, read by copyMethod)
  copyMethod: 102, //      Execute case 0x2f (0043fc60): dest.<text> = source.<conversation name>
  onceUntilEvent: 115, //  Execute case 0x38 (00447e00): run the body once per (this, v) until the event pattern fires
  alwaysTrue: 38, //       Evaluate case 1
  inSet: 45, //            Evaluate case 8 (0044a000): value is one of the labels / inside a range
  assign: 26, //           Execute case 0xa (0043da40)
} as const;
