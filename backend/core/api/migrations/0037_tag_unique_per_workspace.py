"""One tag per key and value in a workspace.

Tags are found again by their text (`get_or_create`), so two rows with the
same workspace, key and tag made every later lookup of that tag fail with
MultipleObjectsReturned. Collapse any existing duplicates before adding the
constraint: move their datasets and visualizations onto the lowest-id row and
delete the rest. The API now trims tags, so rows that differ only by
surrounding whitespace are duplicates too, and the row kept is trimmed (a lone
" ChIP-seq" as well, so a new "ChIP-seq" finds it). Rows without a workspace
or a key aren't covered (Postgres treats NULLs as distinct), nor are ones that
trim to nothing; they're left alone.
"""

from collections import defaultdict

from django.db import migrations, models


def merge_duplicate_tags(apps, schema_editor):
    Tag = apps.get_model("api", "Tag")
    Dataset = apps.get_model("api", "Dataset")
    VisualizationConf = apps.get_model("api", "VisualizationConf")
    groups = defaultdict(list)
    tags = Tag.objects.filter(project_key__isnull=False, key__isnull=False)
    for tag in tags.order_by("id").iterator():
        key, text = tag.key.strip(), tag.tag.strip()
        if key and text:
            groups[(tag.project_key_id, key, text)].append(tag)
    for (_, key, text), rows in groups.items():
        keep, extra = rows[0], rows[1:]
        if extra:
            extra_ids = [row.pk for row in extra]
            for model in (Dataset, VisualizationConf):
                tagged = model.objects.filter(tags__in=extra_ids).distinct()
                for item in tagged:
                    item.tags.add(keep)
            Tag.objects.filter(pk__in=extra_ids).delete()
        if (keep.key, keep.tag) != (key, text):
            Tag.objects.filter(pk=keep.pk).update(key=key, tag=text)


class Migration(migrations.Migration):
    # The merge deletes tags that datasets point at, which leaves deferred
    # foreign key checks pending, and Postgres won't alter a table in the same
    # transaction. So the merge commits in its own, before the constraint.
    atomic = False

    dependencies = [
        ("api", "0036_yac_access_request"),
    ]

    operations = [
        migrations.RunPython(
            merge_duplicate_tags, migrations.RunPython.noop, atomic=True
        ),
        migrations.AddConstraint(
            model_name="tag",
            constraint=models.UniqueConstraint(
                fields=("project_key", "key", "tag"), name="unique_tag_per_workspace"
            ),
        ),
    ]
