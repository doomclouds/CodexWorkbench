import{argv as R,env as le,exit as w,stderr as h,stdout as de}from"node:process";import{execFile as H}from"node:child_process";import{stat as q}from"node:fs/promises";import{dirname as G,join as v}from"node:path";import{env as V,execPath as T}from"node:process";function m(e,t){if(t==="/")return e.startsWith("/");let r=e.replaceAll("\\","/");return/^[A-Za-z]:\//u.test(r)||/^\/\/[^/]+\/[^/]+/u.test(r)}import{env as z}from"node:process";function D(){return Object.fromEntries(Object.entries(z).filter(([e])=>e.toUpperCase()!=="DEEPSEEK_API_KEY"))}async function I(e){try{return(await q(e)).isFile()}catch(t){let r=t.code;if(r==="ENOENT"||r==="ENOTDIR")return!1;throw t}}async function Y(e){let t=v(e,"node_modules","npm","bin","npm-cli.js");if(await I(t))return new Promise(r=>{H(T,[t,"prefix","--global"],{cwd:e,env:D(),shell:!1,windowsHide:!0,timeout:2e3,maxBuffer:32768},(n,i)=>{let a=i.trim();if(n||/[\r\n\0]/u.test(a)){r(void 0);return}r(m(a,"\\")?a:void 0)})})}async function W(){let e=G(T),t=await Y(e),r=V.APPDATA,n=r&&m(r,"\\")?v(r,"npm"):void 0,i=[t,n,e];for(let a of i){if(!a||!m(a,"\\"))continue;let s=v(a,"node_modules","@deepseek-ai","dsh","lib","bin.js");if(await I(s))return s}}import{Buffer as P,isUtf8 as J}from"node:buffer";import{spawn as Z}from"node:child_process";import{dirname as Q,win32 as f}from"node:path";import{env as C,platform as F}from"node:process";var O=String.raw`
ObjC.import('Foundation');
ObjC.import('Security');

function constant(name) {
    return ObjC.castRefToObject($[name]);
}

function query(target) {
    const dictionary = $.NSMutableDictionary.alloc.init;
    dictionary.setObjectForKey(constant('kSecClassGenericPassword'), constant('kSecClass'));
    dictionary.setObjectForKey(target, constant('kSecAttrService'));
    dictionary.setObjectForKey('DEEPSEEK_API_KEY', constant('kSecAttrAccount'));
    return dictionary;
}

function found(status) {
    if (status === 0) return true;
    if (status === -25300) return false; // errSecItemNotFound
    throw Error('Keychain operation failed.');
}

function has(target) {
    return found($.SecItemCopyMatching(query(target), null));
}

function read(target) {
    const request = query(target);
    request.setObjectForKey(ObjC.wrap(true), constant('kSecReturnData'));
    const result = Ref();
    if (!found($.SecItemCopyMatching(request, result))) return 'missing';
    const data = ObjC.castRefToObject(result[0]);
    return 'read:' + ObjC.unwrap(data.base64EncodedStringWithOptions(0));
}

function valid(value, data) {
    return typeof value === 'string' && value.length > 0 && !/[^\x21-\x7E]/.test(value)
        && data.length <= 2560;
}

function write(target, data) {
    const value = ObjC.unwrap($.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding));
    if (!valid(value, data)) throw Error('Invalid credential.');
    const updates = $.NSMutableDictionary.alloc.init;
    updates.setObjectForKey(data, constant('kSecValueData'));
    const status = $.SecItemUpdate(query(target), updates);
    if (found(status)) return 'saved';
    const item = query(target);
    item.setObjectForKey(data, constant('kSecValueData'));
    const addStatus = $.SecItemAdd(item, null);
    if (addStatus === -25299) { // errSecDuplicateItem: concurrent save
        if (!found($.SecItemUpdate(query(target), updates))) throw Error('Keychain operation failed.');
    } else if (!found(addStatus)) {
        throw Error('Keychain operation failed.');
    }
    return 'saved';
}

function remove(target) {
    return found($.SecItemDelete(query(target))) ? 'deleted' : 'missing';
}

function makeAlert(title, message, action) {
    ObjC.import('AppKit');
    const app = $.NSApplication.sharedApplication;
    app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
    app.activateIgnoringOtherApps(true);
    const alert = $.NSAlert.alloc.init;
    alert.messageText = title;
    alert.informativeText = message;
    alert.addButtonWithTitle(action);
    alert.addButtonWithTitle('Cancel');
    return alert;
}

function promptUpdate(target) {
    const alert = makeAlert('Luming Teams - DeepSeek API Key',
        'Enter a DeepSeek API key. Saving will replace any existing key for this DSH runtime.', 'Save key');
    const field = $.NSSecureTextField.alloc.initWithFrame($.NSMakeRect(0, 0, 320, 24));
    alert.accessoryView = field;
    alert.window.initialFirstResponder = field;
    while (alert.runModal === $.NSAlertFirstButtonReturn) {
        const input = field.stringValue;
        const data = input.dataUsingEncoding($.NSUTF8StringEncoding);
        if (valid(ObjC.unwrap(input), data)) return write(target, data);
        alert.informativeText = 'Enter a non-empty API key using printable ASCII characters (up to 2560 bytes).';
    }
    return 'cancelled';
}

function promptDelete(target) {
    if (!has(target)) return 'missing';
    const alert = makeAlert('Luming Teams - DeepSeek API Key',
        'Delete the saved DeepSeek API key for this DSH runtime?', 'Delete key');
    alert.alertStyle = $.NSAlertStyleWarning;
    alert.buttons.objectAtIndex(0).keyEquivalent = '';
    alert.buttons.objectAtIndex(1).keyEquivalent = '\r';
    return alert.runModal === $.NSAlertFirstButtonReturn ? remove(target) : 'cancelled';
}

function run(argv) {
    const operation = argv[0];
    const target = argv[1];
    switch (operation) {
        case 'has': return has(target) ? 'present' : 'missing';
        case 'read': return read(target);
        case 'write': return write(target, $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile);
        case 'delete': return remove(target);
        case 'promptUpdate': return promptUpdate(target);
        case 'promptDelete': return promptDelete(target);
        default: throw Error('Unknown credential operation.');
    }
}
`;var k=String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public static class TeamsCredential {
    private const uint Generic = 1;
    private const uint LocalMachine = 2;
    private const int NotFound = 1168;
    private const int MaxSize = 2560;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct Credential {
        public uint Flags, Type;
        public string TargetName, Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public uint CredentialBlobSize;
        public IntPtr CredentialBlob;
        public uint Persist, AttributeCount;
        public IntPtr Attributes;
        public string TargetAlias, UserName;
    }

    [DllImport("Advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true, ExactSpelling = true)]
    private static extern bool CredReadW(string target, uint type, uint flags, out IntPtr credential);
    [DllImport("Advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true, ExactSpelling = true)]
    private static extern bool CredWriteW(ref Credential credential, uint flags);
    [DllImport("Advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true, ExactSpelling = true)]
    private static extern bool CredDeleteW(string target, uint type, uint flags);
    [DllImport("Advapi32.dll")]
    private static extern void CredFree(IntPtr credential);

    private static IntPtr Find(string target) {
        IntPtr pointer;
        if (CredReadW(target, Generic, 0, out pointer)) return pointer;
        int error = Marshal.GetLastWin32Error();
        if (error == NotFound) return IntPtr.Zero;
        throw new Win32Exception(error);
    }

    public static bool Has(string target) {
        IntPtr pointer = Find(target);
        if (pointer == IntPtr.Zero) return false;
        CredFree(pointer);
        return true;
    }

    public static byte[] Read(string target) {
        IntPtr pointer = Find(target);
        if (pointer == IntPtr.Zero) return null;
        try {
            Credential credential = (Credential)Marshal.PtrToStructure(pointer, typeof(Credential));
            if (credential.CredentialBlobSize == 0 || credential.CredentialBlobSize > MaxSize)
                throw new InvalidOperationException("Invalid credential size.");
            byte[] bytes = new byte[credential.CredentialBlobSize];
            Marshal.Copy(credential.CredentialBlob, bytes, 0, bytes.Length);
            return bytes;
        } finally { CredFree(pointer); }
    }

    public static bool Valid(string value) {
        if (String.IsNullOrEmpty(value) || value.Length > MaxSize) return false;
        foreach (char character in value) {
            if (character < 0x21 || character > 0x7e) return false;
        }
        return true;
    }

    public static void Write(string target, byte[] bytes) {
        if (!Valid(new UTF8Encoding(false, true).GetString(bytes)))
            throw new InvalidOperationException("Invalid credential.");
        IntPtr pointer = Marshal.AllocHGlobal(bytes.Length);
        try {
            Marshal.Copy(bytes, 0, pointer, bytes.Length);
            Credential credential = new Credential {
                Type = Generic,
                TargetName = target,
                UserName = "DEEPSEEK_API_KEY",
                CredentialBlobSize = (uint)bytes.Length,
                CredentialBlob = pointer,
                Persist = LocalMachine
            };
            if (!CredWriteW(ref credential, 0)) throw new Win32Exception(Marshal.GetLastWin32Error());
        } finally {
            for (int i = 0; i < bytes.Length; i++) Marshal.WriteByte(pointer, i, 0);
            Marshal.FreeHGlobal(pointer);
            Array.Clear(bytes, 0, bytes.Length);
        }
    }

    public static void WriteInput(string target) {
        using (Stream input = Console.OpenStandardInput())
        using (MemoryStream buffer = new MemoryStream()) {
            input.CopyTo(buffer);
            Write(target, buffer.ToArray());
        }
    }

    public static void WriteText(string target, string value) {
        Write(target, Encoding.UTF8.GetBytes(value));
    }

    public static bool Delete(string target) {
        if (CredDeleteW(target, Generic, 0)) return true;
        int error = Marshal.GetLastWin32Error();
        if (error == NotFound) return false;
        throw new Win32Exception(error);
    }
}
'@

function Show-CredentialDialog {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    [System.Windows.Forms.Application]::EnableVisualStyles()
    $form = New-Object System.Windows.Forms.Form
    try {
        $form.Text = 'Luming Teams - DeepSeek API Key'
        $form.StartPosition = 'CenterScreen'
        $form.FormBorderStyle = 'FixedDialog'
        $form.ClientSize = New-Object System.Drawing.Size(440, 162)
        $form.MaximizeBox = $false
        $form.MinimizeBox = $false
        $form.TopMost = $true
        $label = New-Object System.Windows.Forms.Label
        $label.Text = 'Enter a DeepSeek API key. Saving will replace any existing key for this DSH runtime.'
        $label.Location = New-Object System.Drawing.Point(16, 12)
        $label.Size = New-Object System.Drawing.Size(408, 42)
        $field = New-Object System.Windows.Forms.TextBox
        $field.UseSystemPasswordChar = $true
        $field.Location = New-Object System.Drawing.Point(16, 62)
        $field.Size = New-Object System.Drawing.Size(408, 28)
        $field.MaxLength = 2560
        $save = New-Object System.Windows.Forms.Button
        $save.Text = 'Save key'
        $save.Location = New-Object System.Drawing.Point(220, 116)
        $save.Size = New-Object System.Drawing.Size(98, 30)
        $save.Enabled = $false
        $cancel = New-Object System.Windows.Forms.Button
        $cancel.Text = 'Cancel'
        $cancel.Location = New-Object System.Drawing.Point(326, 116)
        $cancel.Size = New-Object System.Drawing.Size(98, 30)
        $save.DialogResult = 'OK'
        $cancel.DialogResult = 'Cancel'
        $field.Add_TextChanged({ $save.Enabled = [TeamsCredential]::Valid($field.Text) })
        $form.Controls.AddRange(@($label, $field, $save, $cancel))
        $form.AcceptButton = $save
        $form.CancelButton = $cancel
        $form.ActiveControl = $field
        if ($form.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { return 'cancelled' }
        [TeamsCredential]::WriteText($target, $field.Text)
        return 'saved'
    } finally {
        $form.Dispose()
    }
}

switch ($operation) {
    'has' {
        if ([TeamsCredential]::Has($target)) { [Console]::Write('present') } else { [Console]::Write('missing') }
    }
    'read' {
        $bytes = [TeamsCredential]::Read($target)
        if ($null -eq $bytes) { [Console]::Write('missing') } else {
            try { [Console]::Write('read:' + [Convert]::ToBase64String($bytes)) }
            finally { [Array]::Clear($bytes, 0, $bytes.Length) }
        }
    }
    'write' { [TeamsCredential]::WriteInput($target); [Console]::Write('saved') }
    'delete' {
        if ([TeamsCredential]::Delete($target)) { [Console]::Write('deleted') } else { [Console]::Write('missing') }
    }
    'promptUpdate' { [Console]::Write((Show-CredentialDialog)) }
    'promptDelete' {
        if (![TeamsCredential]::Has($target)) { [Console]::Write('missing'); break }
        Add-Type -AssemblyName System.Windows.Forms
        $answer = [System.Windows.Forms.MessageBox]::Show(
            'Delete the saved DeepSeek API key for this DSH runtime?',
            'Luming Teams - DeepSeek API Key',
            [System.Windows.Forms.MessageBoxButtons]::YesNo,
            [System.Windows.Forms.MessageBoxIcon]::Warning,
            [System.Windows.Forms.MessageBoxDefaultButton]::Button2)
        if ($answer -ne [System.Windows.Forms.DialogResult]::Yes) { [Console]::Write('cancelled'); break }
        if ([TeamsCredential]::Delete($target)) { [Console]::Write('deleted') } else { [Console]::Write('missing') }
    }
}
`;var X=/^CodexWorkbench\/luming-teams\/(?:deepseek-api-key|test-credentials)\/[a-f0-9]{64}$/u,ee=2560,te=8192;function N(e){if(!(e.length>0&&!/[^\x21-\x7E]/u.test(e))||e.length>ee)throw new Error("Invalid DeepSeek API key.")}function re(){let e={};for(let t of["SystemRoot","WINDIR","TEMP","TMP","USERPROFILE","APPDATA","LOCALAPPDATA","HOME","TMPDIR","LANG"])C[t]!==void 0&&(e[t]=C[t]);return e}function ne(e,t){let r=re();if(F==="win32"){let n=C.SystemRoot;if(!n||!f.isAbsolute(n))throw new Error("Windows Credential Manager requires the system PowerShell installation.");let i=f.join(n,"System32","WindowsPowerShell","v1.0");r.PSModulePath=f.join(i,"Modules");let a=`$operation = '${e}'
$target = '${t}'
${k}`;return{executable:f.join(i,"powershell.exe"),args:["-NoLogo","-NoProfile","-NonInteractive","-STA","-EncodedCommand",P.from(a,"utf16le").toString("base64")],environment:r}}if(F==="darwin")return{executable:"/usr/bin/osascript",args:["-l","JavaScript","-e",O,e,t],environment:r};throw new Error("System credential storage requires Windows Credential Manager or macOS Keychain.")}function g(e){return new Error(`Invalid response from system credential storage (${e}).`)}function d(e,t,r){let{executable:n,args:i,environment:a}=ne(e,t);return new Promise((s,c)=>{let o=Z(n,i,{cwd:Q(n),env:a,shell:!1,windowsHide:!e.startsWith("prompt"),stdio:["pipe","pipe","ignore"]}),b=[],x=0,U=setTimeout(()=>{o.kill(),c(new Error(`System credential storage timed out (${e}).`))},e.startsWith("prompt")?3e5:3e4);o.stdout.on("data",l=>{if(x+=l.length,x>te){l.fill(0),o.kill(),c(g(e));return}b.push(l)}),o.once("error",()=>{c(new Error(`Unable to start system credential storage (${e}).`))}),o.once("close",l=>{clearTimeout(U);let A=P.concat(b);b.forEach(K=>K.fill(0));try{l!==0?c(new Error(`System credential storage failed (${e}, exit ${l??"unknown"}).`)):s(A.toString("utf8").trim())}finally{A.fill(0)}}),o.stdin.on("error",()=>{o.kill(),c(new Error(`System credential storage input failed (${e}).`))}),o.stdin.end(r)})}function u(e,t,r){let n=t.find(i=>i===e);if(n===void 0)throw g(r);return n}function _(e){if(X.exec(e)?.[0]!==e)throw new Error("Invalid Teams credential target.");return{async has(){let t=await d("has",e);return u(t,["present","missing"],"has")==="present"},async read(){let t=await d("read",e);if(t==="missing")return;let r=/^read:([A-Za-z0-9+/]+={0,2})$/u.exec(t)?.[1];if(r===void 0)throw g("read");let n=P.from(r,"base64");try{if(n.toString("base64")!==r||!J(n))throw g("read");let i=n.toString("utf8");return N(i),i}finally{n.fill(0)}},async write(t){N(t),u(await d("write",e,t),["saved"],"write")},async delete(){return u(await d("delete",e),["deleted","missing"],"delete")==="deleted"},async promptUpdate(){return u(await d("promptUpdate",e),["saved","cancelled"],"promptUpdate")},async promptDelete(){return u(await d("promptDelete",e),["deleted","cancelled","missing"],"promptDelete")}}}import{createHash as ie}from"node:crypto";import{readFile as E,realpath as y}from"node:fs/promises";import{delimiter as ae,dirname as p,isAbsolute as $,join as S}from"node:path";import{env as oe,execPath as se,platform as M}from"node:process";async function j(e){if(M==="win32")return e();if(M==="darwin")for(let t of(oe.PATH??"").split(ae).filter($))try{return await y(S(t,"dsh"))}catch(r){if(r.code!=="ENOENT")throw r}}async function L(e,t){if(!$(e)||t!==null&&!$(t))return;let r=await y(e);if(t!==null&&await y(t)!==r)return;let n=p(p(r));if(r!==S(p(p(p(n))),"node_modules","@deepseek-ai","dsh","lib","bin.js"))return;let i=await E(S(n,"package.json"),"utf8"),a=JSON.parse(i);if(a.name!=="@deepseek-ai/dsh"||a.bin?.dsh!=="lib/bin.js"||!a.version)return;let s=ie("sha256").update(JSON.stringify(["https://api.deepseek.com/anthropic",await y(se),r,i])).update(await E(r)).update(await E(S(n,"lib","profile-boot.js"))).digest("hex");return{script:r,target:"CodexWorkbench/luming-teams/deepseek-api-key/"+s}}async function B(e){let t=await j(W);if(!t)return;let r=await L(t,e);return r&&{script:r.script,store:_(r.target)}}async function ce(){let e=le.DEEPSEEK_API_KEY;(R.length!==3||R[2]!=="--from-env"||!e)&&(h.write(`Use --from-env with DEEPSEEK_API_KEY set. Never pass the key as an argument.
`),w(1));let t=await B(null);t||(h.write(`No eligible DeepSeek Harness installation found.
`),w(1));let{store:r}=t,n=await r.read();if(n!==void 0&&n!==e&&(h.write(`A different credential exists. Use the native update dialog in Teams.
`),w(1)),n||await r.write(e),await r.read()!==e)throw new Error("Verification failed.");de.write(`System credential verified. The environment variable was preserved.
`)}try{await ce()}catch(e){h.write(e instanceof Error?`Could not import and verify the system credential.
`:`Unexpected credential storage failure.
`),w(1)}
