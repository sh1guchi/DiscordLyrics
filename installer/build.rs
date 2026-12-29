fn main() {
    println!("cargo:rerun-if-changed=DiscordLyrics.ico");
    println!("cargo:rerun-if-changed=setup.rc");
    embed_resource::compile("setup.rc", embed_resource::NONE)
        .manifest_required()
        .expect("Cannot embed DiscordLyrics icon");
}
