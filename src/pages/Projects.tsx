import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/layout/EmptyState";
import { ListSkeleton, PageSkeleton } from "@/components/layout/Skeletons";
import { RowList } from "@/components/layout/RowList";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Pencil, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { logger } from "@/lib/logger";

interface Project {
  id: string;
  title: string;
  description: string | null;
  impact: string | null;
  year: number | null;
  tags: string[];
}

const Projects = () => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    impact: "",
    year: new Date().getFullYear(),
    tags: "",
  });
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    if (!authLoading && !user) {
      navigate("/auth");
    }
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (user) {
      fetchProjects();
    }
  }, [user]);

  const fetchProjects = async () => {
    try {
      const { data, error } = await supabase
        .from("user_projects")
        .select("*")
        .order("year", { ascending: false });

      if (error) throw error;
      setProjects(data || []);
    } catch (error) {
      logger.error("Error fetching projects", error);
      toast({
        title: "Error",
        description: "Failed to load projects",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const projectData = {
      title: formData.title,
      description: formData.description || null,
      impact: formData.impact || null,
      year: formData.year,
      tags: formData.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
      user_id: user.id,
    };

    try {
      if (editingProject) {
        const { error } = await supabase
          .from("user_projects")
          .update(projectData)
          .eq("id", editingProject.id);

        if (error) throw error;
        toast({ title: "Project updated" });
      } else {
        const { error } = await supabase.from("user_projects").insert([projectData]);

        if (error) throw error;
        toast({ title: "Project added" });
      }

      setIsDialogOpen(false);
      setEditingProject(null);
      setFormData({ title: "", description: "", impact: "", year: new Date().getFullYear(), tags: "" });
      fetchProjects();
    } catch (error) {
      logger.error("Error saving project", error);
      toast({
        title: "Error",
        description: "Failed to save project",
        variant: "destructive",
      });
    }
  };

  const handleEdit = (project: Project) => {
    setEditingProject(project);
    setFormData({
      title: project.title,
      description: project.description || "",
      impact: project.impact || "",
      year: project.year || new Date().getFullYear(),
      tags: project.tags.join(", "),
    });
    setIsDialogOpen(true);
  };

  const handleDeleteClick = (id: string) => {
    setProjectToDelete(id);
    setDeleteDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!projectToDelete) return;

    try {
      const { error } = await supabase.from("user_projects").delete().eq("id", projectToDelete);

      if (error) throw error;
      toast({ title: "Project deleted" });
      fetchProjects();
      setDeleteDialogOpen(false);
      setProjectToDelete(null);
    } catch (error) {
      logger.error("Error deleting project", error);
      toast({
        title: "Error",
        description: "Failed to delete project",
        variant: "destructive",
      });
    }
  };

  if (authLoading || !user) {
    return <PageSkeleton variant="list" />;
  }

  const openNew = () => {
    setEditingProject(null);
    setFormData({ title: "", description: "", impact: "", year: new Date().getFullYear(), tags: "" });
    setIsDialogOpen(true);
  };

  return (
    <PageShell>
      <SEO title="My projects" noindex />
      <div className="max-w-[48rem]">
          <PageHeader
            title="My projects"
            description="Research, leadership and service work, written down while you still remember the details."
            actions={
            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
              <DialogTrigger asChild>
                <Button onClick={() => {
                  setEditingProject(null);
                  setFormData({ title: "", description: "", impact: "", year: new Date().getFullYear(), tags: "" });
                }}>
                  Add a project
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl">
                <DialogHeader>
                  <DialogTitle>{editingProject ? "Edit project" : "Add a project"}</DialogTitle>
                  <DialogDescription>
                    {editingProject ? "Change anything that's out of date." : "Only the title is required. You can fill in the rest later."}
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <Label htmlFor="project-title">Title</Label>
                    <Input
                      id="project-title"
                      className="mt-2"
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      required
                      placeholder="Project title"
                    />
                  </div>
                  <div>
                    <Label htmlFor="project-description">Description</Label>
                    <Textarea
                      id="project-description"
                      className="mt-2"
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder="What you did and who it was for"
                      rows={3}
                    />
                  </div>
                  <div>
                    <Label htmlFor="project-impact">Impact</Label>
                    <Textarea
                      id="project-impact"
                      className="mt-2"
                      value={formData.impact}
                      onChange={(e) => setFormData({ ...formData, impact: e.target.value })}
                      placeholder="What changed because of it? Numbers help."
                      rows={2}
                    />
                  </div>
                  <div>
                    <Label htmlFor="project-year">Year</Label>
                    <Input
                      id="project-year"
                      className="mt-2 tabular-nums"
                      type="number"
                      value={formData.year}
                      onChange={(e) => setFormData({ ...formData, year: parseInt(e.target.value) })}
                      min="1900"
                      max="2100"
                    />
                  </div>
                  <div>
                    <Label htmlFor="project-tags">Tags</Label>
                    <p className="mt-1 text-meta text-muted-foreground">Separate them with commas.</p>
                    <Input
                      id="project-tags"
                      className="mt-2"
                      value={formData.tags}
                      onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
                      placeholder="Research, community, leadership"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)}>
                      Cancel
                    </Button>
                    <Button type="submit">{editingProject ? "Save changes" : "Add project"}</Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
            }
          />

          {loading ? (
            <ListSkeleton rows={3} />
          ) : projects.length === 0 ? (
            <EmptyState
              title="No projects yet"
              description="Add research, leadership or service work now, so it's written down when your application asks for it."
              action={<Button onClick={openNew}>Add your first project</Button>}
            />
          ) : (
            <RowList aria-label="Your projects">
              {projects.map((project) => (
                <li key={project.id} className="flex items-start gap-4 px-4 py-4">
                  <div className="min-w-0 flex-1">
                    <h2 className="text-h4 font-semibold text-foreground">{project.title}</h2>
                    {(project.year || project.tags.length > 0) && (
                      <p className="mt-0.5 text-meta text-muted-foreground">
                        {project.year && <span className="tabular-nums">{project.year}</span>}
                        {project.year && project.tags.length > 0 && <span aria-hidden="true"> · </span>}
                        {project.tags.length > 0 && <span className="text-indigo">{project.tags.join(", ")}</span>}
                      </p>
                    )}
                    {project.description && <p className="mt-2 text-ui text-foreground">{project.description}</p>}
                    {project.impact && (
                      <p className="mt-2 text-ui text-muted-foreground">
                        <span className="font-medium text-foreground">Impact: </span>
                        {project.impact}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="icon" onClick={() => handleEdit(project)} aria-label={`Edit ${project.title}`} title="Edit">
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteClick(project.id)}
                      aria-label={`Delete ${project.title}`}
                      title="Delete"
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              ))}
            </RowList>
          )}
      </div>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this project?</AlertDialogTitle>
            <AlertDialogDescription>
              It will be gone for good. You can't undo this.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageShell>
  );
};

export default Projects;
