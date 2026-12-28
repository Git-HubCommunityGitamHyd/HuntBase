"use client";

import { BrandingUpload } from "@/app/admin/theme/BrandingUpload";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";

interface Organization {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    bannerUrl: string | null;
    description: string | null;
    createdAt: string;
}

export default function SuperAdminOrganizationsPage() {
    const [orgs, setOrgs] = useState<Organization[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [editing,setEditing] = useState("");
    const [name, setName] = useState("");
    const [slug, setSlug] = useState("");
    const [description, setDescription] = useState("");
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const fetchOrgs = async () => {
        try {
            const res = await fetch("/api/super-admin/organizations");
            const data = await res.json();
            if (data.success) {
                setOrgs(data.data || []);
            }
        } catch (err) {
            console.error("Failed to fetch orgs:", err);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchOrgs();
    }, []);

    const handleCreateOrg = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");

        try {
            const res = await fetch("/api/super-admin/organizations", {
                method: editing ? "PUT" : "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: editing, name, slug, description }),
            });
            const data = await res.json();

            if (data.success) {
                setSuccess("Organization saved");
                setIsDialogOpen(false);
                setName("");
                setSlug("");
                setDescription("");
                fetchOrgs();
                setTimeout(() => setSuccess(""), 3000);
            } else {
                setError(data.message || "Failed to create organization");
            }
        } catch {
            setError("An error occurred");
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold text-white">Organizations</h1>
                    <p className="text-gray-400 mt-1">Manage platform clubs and organizations</p>
                </div>

                <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                    <DialogTrigger asChild onClick={() => {setEditing(""); setName(""); setSlug(""); setDescription(""); setError("");}}>
                        <Button className="bg-white hover:bg-gray-200 text-black">
                            + New Organization
                        </Button>
                    </DialogTrigger>
                    <DialogContent className="bg-black border-white/10 max-w-md">
                        <DialogHeader>
                            <DialogTitle className="text-white">{editing ? "Save changes" : "Create Organization"}</DialogTitle>
                        </DialogHeader>
                        <form onSubmit={handleCreateOrg} className="space-y-4">
                            {error && (
                                <Alert variant="destructive">
                                    <AlertDescription>{error}</AlertDescription>
                                </Alert>
                            )}
                            <div className="space-y-2">
                                <Label className="text-gray-300">Name</Label>
                                <Input
                                    value={name}
                                    onChange={(e) => {
                                        setName(e.target.value);
                                        if (!editing) setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, "-"));
                                    }}
                                    placeholder="GitHub Community GITAM"
                                    className="bg-zinc-900 border-white/10 text-white"
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <Label className="text-gray-300">Slug</Label>
                                <Input
                                    value={slug}
                                    onChange={(e) => setSlug(e.target.value)}
                                    placeholder="github-community"
                                    className="bg-zinc-900 border-white/10 text-white"
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <Label className="text-gray-300">Description</Label>
                                <Input
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    placeholder="Official GitHub student community chapter"
                                    className="bg-zinc-900 border-white/10 text-white"
                                />
                            </div>
                            <Button type="submit" className="w-full bg-white text-black hover:bg-gray-200">
                                {editing ? "Save changes" : "Create Organization"}
                            </Button>
                        </form>
                    </DialogContent>
                </Dialog>
            </div>

            {success && (
                <Alert className="bg-green-500/10 border-green-500/50 text-green-400">
                    <AlertDescription>{success}</AlertDescription>
                </Alert>
            )}

            {isLoading ? (
                <div className="flex justify-center py-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-white"></div>
                </div>
            ) : orgs.length === 0 ? (
                <Card className="bg-zinc-900/50 border-white/10">
                    <CardContent className="py-12 text-center text-gray-400">
                        No organizations found.
                    </CardContent>
                </Card>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {orgs.map((org) => (
                        <Card key={org.id} className="bg-zinc-900/50 border-white/10">
                            <CardHeader>
                                <CardTitle className="text-white flex items-center justify-between">
                                    <span>{org.name}</span>
                                    <span className="text-xs font-normal text-gray-400 bg-white/5 px-2 py-1 rounded">
                                        {org.slug}
                                    </span>
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <Button onClick={() => {setEditing(org.id); setName(org.name); setSlug(org.slug); setDescription(org.description ?? ""); setError(""); setIsDialogOpen(true);}}>Edit organization</Button>
                                {(["logo","banner"] as const).map(kind => <BrandingUpload key={kind} kind={kind} owner={org.id}
                                    saved={kind === "logo" ? org.logoUrl : org.bannerUrl} onSaved={fetchOrgs} onPreview={() => {}} />)}
                                <p className="text-sm text-gray-400">{org.description || "No description provided."}</p>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}
        </div>
    );
}
