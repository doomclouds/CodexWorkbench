import{argv as q,env as Se,exit as b,stderr as v,stdout as we}from"node:process";import{execFile as Y}from"node:child_process";import{stat as Z}from"node:fs/promises";import{dirname as Q,join as x}from"node:path";import{env as X,execPath as I}from"node:process";function f(e,r){if(r==="/")return e.startsWith("/");let t=e.replaceAll("\\","/");return/^[A-Za-z]:\//u.test(t)||/^\/\/[^/]+\/[^/]+/u.test(t)}import{env as J}from"node:process";function W(){return Object.fromEntries(Object.entries(J).filter(([e])=>e.toUpperCase()!=="DEEPSEEK_API_KEY"))}async function O(e){try{return(await Z(e)).isFile()}catch(r){let t=r.code;if(t==="ENOENT"||t==="ENOTDIR")return!1;throw r}}async function ee(e){let r=x(e,"node_modules","npm","bin","npm-cli.js");if(await O(r))return new Promise(t=>{Y(I,[r,"prefix","--global"],{cwd:e,env:W(),shell:!1,windowsHide:!0,timeout:2e3,maxBuffer:32768},(n,i)=>{let a=i.trim();if(n||/[\r\n\0]/u.test(a)){t(void 0);return}t(f(a,"\\")?a:void 0)})})}async function F(){let e=Q(I),r=await ee(e),t=X.APPDATA,n=t&&f(t,"\\")?x(t,"npm"):void 0,i=[r,n,e];for(let a of i){if(!a||!f(a,"\\"))continue;let o=x(a,"node_modules","@deepseek-ai","dsh","lib","bin.js");if(await O(o))return o}}import{Buffer as E,isUtf8 as te}from"node:buffer";import{spawn as re}from"node:child_process";import{dirname as ne,win32 as g}from"node:path";import{env as P,platform as M}from"node:process";var N=String.raw`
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
`;var _=String.raw`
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
`;var ie=/^CodexWorkbench\/luming-teams\/(?:deepseek-api-key|test-credentials)\/[a-f0-9]{64}$/u,ae=2560,oe=8192;function j(e){if(!(e.length>0&&!/[^\x21-\x7E]/u.test(e))||e.length>ae)throw new Error("Invalid DeepSeek API key.")}function se(){let e={};for(let r of["SystemRoot","WINDIR","TEMP","TMP","USERPROFILE","APPDATA","LOCALAPPDATA","HOME","TMPDIR","LANG"])P[r]!==void 0&&(e[r]=P[r]);return e}function le(e,r){let t=se();if(M==="win32"){let n=P.SystemRoot;if(!n||!g.isAbsolute(n))throw new Error("Windows Credential Manager requires the system PowerShell installation.");let i=g.join(n,"System32","WindowsPowerShell","v1.0");t.PSModulePath=g.join(i,"Modules");let a=`$operation = '${e}'
$target = '${r}'
${_}`;return{executable:g.join(i,"powershell.exe"),args:["-NoLogo","-NoProfile","-NonInteractive","-STA","-EncodedCommand",E.from(a,"utf16le").toString("base64")],environment:t}}if(M==="darwin")return{executable:"/usr/bin/osascript",args:["-l","JavaScript","-e",N,e,r],environment:t};throw new Error("System credential storage requires Windows Credential Manager or macOS Keychain.")}function y(e){return new Error(`Invalid response from system credential storage (${e}).`)}function d(e,r,t){let{executable:n,args:i,environment:a}=le(e,r);return new Promise((o,c)=>{let s=re(n,i,{cwd:ne(n),env:a,shell:!1,windowsHide:!e.startsWith("prompt"),stdio:["pipe","pipe","ignore"]}),C=[],T=0,G=setTimeout(()=>{s.kill(),c(new Error(`System credential storage timed out (${e}).`))},e.startsWith("prompt")?3e5:3e4);s.stdout.on("data",l=>{if(T+=l.length,T>oe){l.fill(0),s.kill(),c(y(e));return}C.push(l)}),s.once("error",()=>{c(new Error(`Unable to start system credential storage (${e}).`))}),s.once("close",l=>{clearTimeout(G);let k=E.concat(C);C.forEach(V=>V.fill(0));try{l!==0?c(new Error(`System credential storage failed (${e}, exit ${l??"unknown"}).`)):o(k.toString("utf8").trim())}finally{k.fill(0)}}),s.stdin.on("error",()=>{s.kill(),c(new Error(`System credential storage input failed (${e}).`))}),s.stdin.end(t)})}function u(e,r,t){let n=r.find(i=>i===e);if(n===void 0)throw y(t);return n}function B(e){if(ie.exec(e)?.[0]!==e)throw new Error("Invalid Teams credential target.");return{async has(){let r=await d("has",e);return u(r,["present","missing"],"has")==="present"},async read(){let r=await d("read",e);if(r==="missing")return;let t=/^read:([A-Za-z0-9+/]+={0,2})$/u.exec(r)?.[1];if(t===void 0)throw y("read");let n=E.from(t,"base64");try{if(n.toString("base64")!==t||!te(n))throw y("read");let i=n.toString("utf8");return j(i),i}finally{n.fill(0)}},async write(r){j(r),u(await d("write",e,r),["saved"],"write")},async delete(){return u(await d("delete",e),["deleted","missing"],"delete")==="deleted"},async promptUpdate(){return u(await d("promptUpdate",e),["saved","cancelled"],"promptUpdate")},async promptDelete(){return u(await d("promptDelete",e),["deleted","cancelled","missing"],"promptDelete")}}}import{createHash as me}from"node:crypto";import{readFile as $,realpath as w}from"node:fs/promises";import{delimiter as fe,dirname as m,isAbsolute as A,join as h}from"node:path";import{env as ge,execPath as ye,platform as D}from"node:process";import{execFile as de}from"node:child_process";import{createHash as ce}from"node:crypto";import{readFile as L,realpath as R}from"node:fs/promises";import{join as p}from"node:path";var S="/Contents/Resources/runtime/cli/bin/dsh",ue='anchor apple generic and identifier "com.deepseek.dsh" and certificate leaf[subject.OU] = "NAN929V4UM" and certificate leaf[field.1.2.840.113635.100.6.1.13] exists';function pe(e){return new Promise((r,t)=>{de("/usr/bin/codesign",["--verify","--strict","-R="+ue,e],{env:{},timeout:1e4,maxBuffer:32768},n=>{if(n&&(n.killed||typeof n.code!="number")){t(n);return}r(!n)})})}async function U(e){let r=e.slice(0,-S.length);if(!r.endsWith(".app")||!await pe(r))return;let t=p(r,"Contents"),n=p(t,"MacOS","DeepSeek Harness"),i=p(t,"Resources","app.asar");if(await R(n)!==n||await R(i)!==i)return;let a=p(i,"dsh","node_modules","@deepseek-ai","dsh","lib","bin.js"),o=ce("sha256").update(JSON.stringify(["https://api.deepseek.com/anthropic",n,a])).update(await L(p(t,"_CodeSignature","CodeResources"))).update(await L(n)).digest("hex");return{script:a,desktopExecutable:n,target:"CodexWorkbench/luming-teams/deepseek-api-key/"+o}}async function K(e){if(D==="win32")return e();if(D!=="darwin")return;let r=(ge.PATH??"").split(fe).filter(A).map(t=>h(t,"dsh"));r.push("/Applications/DeepSeek Harness.app"+S);for(let t of r)try{return await w(t)}catch(n){if(n.code!=="ENOENT")throw n}}async function z(e,r){if(!A(e)||r!==null&&!A(r))return;let t=await w(e);if(r!==null&&await w(r)!==t)return;if(D==="darwin"&&t.endsWith(S))return U(t);let n=m(m(t));if(t!==h(m(m(m(n))),"node_modules","@deepseek-ai","dsh","lib","bin.js"))return;let i=await $(h(n,"package.json"),"utf8"),a=JSON.parse(i);if(a.name!=="@deepseek-ai/dsh"||a.bin?.dsh!=="lib/bin.js"||!a.version)return;let o=me("sha256").update(JSON.stringify(["https://api.deepseek.com/anthropic",await w(ye),t,i])).update(await $(t)).update(await $(h(n,"lib","profile-boot.js"))).digest("hex");return{script:t,target:"CodexWorkbench/luming-teams/deepseek-api-key/"+o}}async function H(e){let r=await K(F);if(!r)return;let t=await z(r,e);return t&&{script:t.script,desktopExecutable:t.desktopExecutable,store:B(t.target)}}async function he(){let e=Se.DEEPSEEK_API_KEY;(q.length!==3||q[2]!=="--from-env"||!e)&&(v.write(`Use --from-env with DEEPSEEK_API_KEY set. Never pass the key as an argument.
`),b(1));let r=await H(null);r||(v.write(`No eligible DeepSeek Harness installation found.
`),b(1));let{store:t}=r,n=await t.read();if(n!==void 0&&n!==e&&(v.write(`A different credential exists. Use the native update dialog in Teams.
`),b(1)),n||await t.write(e),await t.read()!==e)throw new Error("Verification failed.");we.write(`System credential verified. The environment variable was preserved.
`)}try{await he()}catch(e){v.write(e instanceof Error?`Could not import and verify the system credential.
`:`Unexpected credential storage failure.
`),b(1)}
