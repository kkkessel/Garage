"""Package an unsigned Garage arm64 executable and local assets."""
from pathlib import Path
import argparse, plistlib, stat, struct, zipfile

def package(binary, output):
    root=Path(__file__).resolve().parents[1]
    raw=binary.read_bytes()
    magic,cpu,sub,kind,num,*_=struct.unpack_from('<8I',raw)
    assert (magic,cpu,sub,kind)==(0xfeedfacf,0x0100000c,0,2)
    cursor=32
    commands={}
    for _ in range(num):
        cmd,size=struct.unpack_from('<II',raw,cursor)
        assert size>=8 and cursor+size<=len(raw)
        commands[cmd]=cursor
        cursor+=size
    platform, minimum, _ = struct.unpack_from('<3I',raw,commands[0x32]+8)
    assert platform==2 and minimum==0x0F0400 and 0x80000028 in commands and 0x1d not in commands
    web=(root/'ios/GarageWeb.html').read_bytes()
    assert b'checkUpdate' in web and b'Garage-0' not in web[:100]
    info=plistlib.loads((root/'ios/Info.plist').read_bytes())
    assert info['CFBundleIdentifier']=='io.kessel.garage' and info['CFBundleShortVersionString']=='0.5.0'
    info.update(MinimumOSVersion='15.4',CFBundleSupportedPlatforms=['iPhoneOS'],UIDeviceFamily=[1])
    output.parent.mkdir(exist_ok=True,parents=True)
    with zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED) as z:
        def add(name,data,mode=0o644):
            item=zipfile.ZipInfo('Payload/Garage.app/'+name)
            item.create_system=3
            item.external_attr=(stat.S_IFREG|mode)<<16
            z.writestr(item,data,compress_type=zipfile.ZIP_DEFLATED)
        add('Garage',raw,0o755)
        add('Info.plist',plistlib.dumps(info,fmt=plistlib.FMT_BINARY))
        add('GarageWeb.html',web)
        for icon in sorted((root/'ios/Icons').glob('*.png')):
            add(icon.name,icon.read_bytes())
    with zipfile.ZipFile(output) as z:
        assert z.testzip() is None and z.read('Payload/Garage.app/Garage')==raw
    print(output.name,output.stat().st_size)
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('binary',type=Path);p.add_argument('output',type=Path)
    a=p.parse_args()
    package(a.binary,a.output)
