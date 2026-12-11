from pathlib import Path
import sys

p = Path(sys.argv[1])
s = p.read_text()
def replace_once(old, new):
    global s
    if s.count(old) != 1:
        raise RuntimeError("Unexpected bridge source; refusing to patch")
    s = s.replace(old, new, 1)

replace_once("const USERS = ['MICHAEL','JAYKE','BERNARD','AUGUST'];",
    """const avatarStore = require('./shared-avatars.cjs').createAvatarStore(require('node:path').join(__dirname, 'shared-avatars.json'));
const USERS = ['MICHAEL','JAYKE','BERNARD','AUGUST'];""")
replace_once("return respond(res,200,{ok:true,online:presence()});",
    "return respond(res,200,{ok:true,online:presence(),avatars:avatarStore.read()});")
replace_once("    if (route!=='/v1/session' && route!=='/v1/password') {",
    "    if (route!=='/v1/session' && route!=='/v1/password' && route!=='/v1/avatars') {")
replace_once("    if (route==='/v1/session') {",
    """    if (route==='/v1/avatars') {
      if (!Number.isInteger(data.index) || data.index<0 || data.index>15)
        return respond(res,400,{ok:false,code:'INVALID_AVATAR'});
      if (!verify(data.username,data.password)) {
        failedAttempt(data.username);
        return respond(res,401,{ok:false,code:'INVALID_CREDENTIALS'});
      }
      attempts.delete(data.username);
      return respond(res,200,{ok:true,avatars:avatarStore.set(data.username,data.index)});
    }
    if (route==='/v1/session') {""")
p.write_text(s)
