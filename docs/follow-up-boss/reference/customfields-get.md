Source: https://docs.followupboss.com/reference/customfields-get

---
updatedAt: 2026-11-10T14:09:40.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /customFields

List all custom fields.

Custom fields can be used when adding an event, adding a person, or updating a person. The account owner can add/edit/delete custom fields in Follow Up Boss (see [using custom fields](https://help.followupboss.com/hc/en-us/articles/360015273733) for more info).

For each custom field the values returned are:

* `label`: The label used for this custom field in the Follow Up Boss web and mobile applications.
* `name`: The name of this custom field in API responses.  This is also name you should use if you wish to update a custom field on a person or send in a custom field with a new lead.
* `type`: Currently we support four types of custom fields (`text`, `date`, `number`, `dropdown`).
* `isRecurring`: This boolean is only used for date fields and indicates whether the field is used for recurring dates (e.g., birthdays, anniversaries) or a specific date (e.g., a closing date).
* `choices`: If the field is a dropdown, then this list of choices are the only valid values for the custom field.

> 📘 How to send and reference Custom Fields
>
> When sending custom field data via a [POST to /v1/events](https://docs.followupboss.com/docs/events-get) or a [PUT to /v1/people](https://docs.followupboss.com/docs/people-id-put) make sure to use the `name` field returned here. Similarly, this applies to retrieving custom fields from the respective GET requests.
>
> For example, to send a value for a field named "Close Price", use the field name `customClosePrice` in the request body.

# OpenAPI definition

```json
{
  "openapi": "3.1.0",
  "info": {
    "title": "api-settings",
    "version": "1.0"
  },
  "servers": [
    {
      "url": "https://api.followupboss.com/v1"
    }
  ],
  "components": {
    "securitySchemes": {
      "sec0": {
        "type": "http",
        "scheme": "basic"
      }
    }
  },
  "security": [
    {
      "sec0": []
    }
  ],
  "paths": {
    "/customFields": {
      "get": {
        "summary": "/customFields",
        "description": "List all custom fields.",
        "operationId": "customfields-get",
        "parameters": [
          {
            "name": "limit",
            "in": "query",
            "description": "Number of results to return. Max 100.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 10
            }
          },
          {
            "name": "offset",
            "in": "query",
            "description": "Specifies the number of rows to skip, before starting to return results.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 0
            }
          },
          {
            "name": "label",
            "in": "query",
            "description": "Find custom field by label.",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "sort",
            "in": "query",
            "description": "Sorts results based on the provided field name. Prepending the field with a minus sign (-) sorts the results in descending order.",
            "schema": {
              "type": "string",
              "enum": [
                "id",
                "name",
                "orderWeight"
              ],
              "default": "id (desc)"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"customfields\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": \"4\"\n  },\n  \"customfields\": [\n    {\n      \"id\": 2,\n      \"label\": \"Birthday\",\n      \"name\": \"customBirthday\",\n      \"type\": \"date\",\n      \"isRecurring\": true\n    },\n    {\n      \"id\": 4,\n      \"label\": \"Facebook\",\n      \"name\": \"customFacebook\",\n      \"type\": \"text\"\n    },\n    {\n      \"id\": 6,\n      \"label\": \"Looking for\",\n      \"name\": \"customLookingFor\",\n      \"type\": \"dropdown\",\n      \"choices\": [\n          \"Apartment\",\n          \"Townhouse\",\n          \"Detached House\"\n      ]\n    },\n    {\n      \"id\": 7,\n      \"label\": \"Close price\",\n      \"name\": \"customClosePrice\",\n      \"type\": \"number\"\n    }\n  ]\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "_metadata": {
                      "type": "object",
                      "properties": {
                        "collection": {
                          "type": "string",
                          "example": "customfields"
                        },
                        "offset": {
                          "type": "integer",
                          "example": 0,
                          "default": 0
                        },
                        "limit": {
                          "type": "integer",
                          "example": 10,
                          "default": 0
                        },
                        "total": {
                          "type": "string",
                          "example": "4"
                        }
                      }
                    },
                    "customfields": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "id": {
                            "type": "integer",
                            "example": 2,
                            "default": 0
                          },
                          "label": {
                            "type": "string",
                            "example": "Birthday"
                          },
                          "name": {
                            "type": "string",
                            "example": "customBirthday"
                          },
                          "type": {
                            "type": "string",
                            "example": "date"
                          },
                          "isRecurring": {
                            "type": "boolean",
                            "example": true,
                            "default": true
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  },
  "x-readme": {
    "headers": [],
    "explorer-enabled": true,
    "proxy-enabled": true
  },
  "x-readme-fauxas": true
}
```
